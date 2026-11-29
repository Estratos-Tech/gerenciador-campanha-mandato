# Registro de validações

## 2026-11-28 — Reversão da publicação da Biblioteca 2 em homologação

- A publicação de Hosting registrada abaixo foi revertida a pedido do responsável. Nenhum build novo foi enviado: o Firebase Hosting promoveu novamente as versões finalizadas imediatamente anteriores nos canais `live`.
- `campanha-ulissis-lima-hml` voltou para a versão `f4fe43f830d497b9`; `gerenciador-campanha-hml` voltou para `075c2cc092433cf2`. A API do Hosting confirmou `releaseType: ROLLBACK` e os dois canais ativos apontando para essas versões.
- Smoke externo em `/emendas`, com cache-buster, retornou HTTP 200 nos dois domínios. O HTML remoto deixou de referenciar os assets com hash do build Biblioteca 2 publicado às `00:43:55Z`.
- A Biblioteca 2 permaneceu somente na prévia local `http://127.0.0.1:5193`; `/emendas?exercicio=2026` respondeu HTTP 200. Functions, regras, índices, Storage, IAM e produção continuaram inalterados.

## 2026-11-28 — Publicação da Biblioteca 2 em homologação

- Ambiente: Firebase HML `campanha-ulissis-lima-hml`, a partir da branch local `codex/biblioteca-2-migracao`, ainda sem commit ou push. A configuração pública foi obtida do app Web ativo `Campanha Homologacao Web` e validada contra o projeto antes do build; nenhum valor sintético das fixtures foi usado no artefato publicado.
- Escopo: somente Firebase Hosting. O mesmo build de `firebase-dist` foi publicado nos sites `campanha-ulissis-lima-hml` e `gerenciador-campanha-hml`. Functions, regras, índices, Storage, IAM e produção não foram publicados nem alterados.
- Antes da publicação passaram `npm run check:deploy` com a configuração HML real, `npm run check:frontend`, `npm run lint` com avisos anteriores, `npm run check:docs` e `git diff --check`. Na suíte unitária agregada, 103 dos 105 arquivos passaram no ambiente confinado; os dois arquivos que dependem de processo/porta local foram repetidos fora dessa restrição e seus 17 casos passaram. O build manteve o aviso não fatal de chunks maiores que 500 kB.
- O Firebase CLI 15.30.0 concluiu upload, finalização e release dos dois sites. Smoke externo em `/`, `/emendas` e `/agenda` retornou HTTP 200 nos dois domínios e o HTML servido referenciou todos os assets com hash do build atual. Os primeiros assets JavaScript responderam HTTP 200 com cache imutável.
- URLs: `https://campanha-ulissis-lima-hml.web.app` e `https://gerenciador-campanha-hml.web.app`.
- Limitações: o smoke foi anônimo e não executou login, matriz real de perfis/tenants, gravações, integrações externas, leitor de tela, zoom nativo ou impressão. Não houve operação financeira nem envio de mensagem real.

## 2026-11-28 — Migração visual B2, pilotos e shell

- Branch `codex/biblioteca-2-migracao`, baseada em `developer` (`fa549d3`), com mudanças locais ainda sem commit. Referência visual e plano foram incorporados; a migração completa segue pendente.
- `npx tsc -p tsconfig.biblioteca-2.json` passou para catálogo, composições e cenários com transporte fictício. A checagem ampliada detectou um acesso possivelmente nulo na renderização do Kanban; foi protegido e a checagem passou novamente. Essa configuração substitui Firebase por fixtures e não certifica os tipos globais da aplicação.
- Passaram os cinco arquivos executados com `node --test`: `beneficiary-multi-year`, `amendments-dashboard-cache`, `amendment-notifications-store`, `amendment-alert-model` e `app-routes`. O build frontend canônico passou com configuração Firebase pública sintética de HML, mantendo o aviso de chunks grandes. O lint passou com avisos anteriores.
- No navegador, com componentes reais e transporte em memória: salvar responsável e anotação, retornar ao card, fechar o painel com Escape/retorno de foco, consultar beneficiário em dois exercícios, alterar a seleção sem aplicar e depois consultar um exercício. Zero confirmado e ausência permaneceram distintos. A consulta ficou sem overflow horizontal em 390/768/1440px, e os campos/ações medidos alcançaram 44px.
- O shell de apresentação foi extraído sem mover consultas ou autorização. O cenário local confirmou a navegação compacta e, no celular, Sheet com conteúdo fechado fora da ordem de teclado, foco contido ao abrir, Escape com retorno ao acionador e fechamento ao escolher uma seção.
- Na central de Alertas fictícia, ler uma emenda e uma publicação atualizou seus textos e contagens; a preferência de e-mail respondeu pelo transporte em memória. Não houve envio real, coleta remota ou teste de integração autenticada. Capturas por perfil real, leitor de tela, matriz integral, impressão e demais rotas continuam pendentes.
- A continuação preparou o escopo visual para os demais módulos e fluxos públicos, extraindo visão geral/rede em `app/campaign-overview.tsx`. Os portais recebem a adoção pelo contexto de apresentação. Cabeçalhos, superfícies, controles, tabelas, temas e estados mantêm os adapters do domínio. Isso não declara aceite integral dos lotes 5–10.
- No cenário do dashboard de Emendas, a comparação financeira foi conferida com tabela equivalente: R$ 600.000 de dotação, R$ 300.000 empenhados e R$ 0 pago. O diálogo PDF foi medido em 390px com corpo rolável, ações alcançáveis e fechamento de 44 × 44px; Escape retornou ao acionador. Mapas, linha do tempo e PDF conservaram modelos e recortes; não houve certificação da impressão final.
- A visão geral de Campanha foi conferida com pessoas fictícias, resumo, ranking e grupos; cadastro real foi aberto na prévia offline em 390px. Após corrigir as associações, nome, WhatsApp, origem e indicador apareceram com nomes acessíveis; Escape devolveu foco a “Novo cadastro”. O menu mobile real exibiu a navegação dentro do Sheet. Houve perda de conexão do navegador, seguida de recuperação na continuação; as evidências adicionais estão abaixo. A matriz completa de rotas, perfis e estados permanece sem aceite global.
- `npm run check:frontend` passou para as fontes React/Vite e fixtures com tipos Firebase reais. O diagnóstico anterior encontrou a prop de usuário já fornecida pelo shell mas ignorada pelo botão de alertas; o botão passou a repassá-la ao cache existente. A entrada Next legada `app/layout.tsx`, fora do build publicado, permanece excluída dessa checagem, sem instalar outra plataforma.
- A mesma seleção de arquivos da suíte unitária canônica foi executada com concorrência 2 e limite de 300 segundos por arquivo: **652 testes aprovados, zero falhas/cancelamentos**. Antes disso, o limite experimental de 60 segundos interrompeu o teste de documentos com mais de 100 páginas, e a sandbox negou o servidor HTTP local da API FNS; o teste longo passou com limite adequado e os seis cenários FNS passaram com permissão de bind local. As regressões de Comunicação identificaram um wrapper de apresentação desnecessário; ele foi removido, preservando a composição esperada, e os testes passaram sem enfraquecer asserts.
- Os novos testes de apresentação cobrem contagens com inativos, prioridade do resumo recebido, níveis da rede ocultos pelo zoom, marca fornecida e contagem de alertas por usuário/tenant. O teste de contraste verifica as cores dos tokens nos extremos conservadores dos gradientes: mínimo de conteúdo/ajuda/link de 10,536/4,828/4,668 no claro e 6,121/5,034/4,762 no escuro. Links foram ajustados para cumprir 4,5:1; o cálculo não certifica imagens, SVGs ou todos os overrides de domínio.
- `npm run check:deploy` passou com configuração pública Firebase sintética, compilando frontend e Functions sem publicar. `npm run lint` passou com avisos existentes. O build isolado das três entradas de fixtures passou com bloqueio explícito do cliente Firebase real, inclusive importação relativa. As entradas/strings das fixtures não foram encontradas no build publicado; o arquivo público de tokens foi conferido byte a byte. O conteúdo dentro de `body` das duas páginas legais estáticas foi comparado integralmente com o HEAD e permaneceu igual.
- Após recuperar o navegador, a despesa em 390px revelou um corpo em `div` cortado pelo overlay. A rolagem foi aplicada ao corpo, mantendo cabeçalho, fechamento e rodapé; o modal passou a ter 810px de altura útil e o corpo 570px com 2.031px de conteúdo rolável. O campo de observações ficou alcançável e o formulário foi cancelado, sem gravação. Os seletores passaram a apresentar “Comprometido” e “Previsão da campanha”, preservando os valores internos. A página também foi medida em 768 e 1440px sem overflow global.
- As páginas Grupos, Agenda, Financeiro, Pagamentos, Pesquisa, Meu Resultado, Estratégias, Conformidade, Configurações e Resultados foram medidas em viewport de 390px; após correções, a largura do documento ficou em 380px, descontada a scrollbar. Configurações inicialmente atingia 396px; a quebra da linha de ações do WhatsApp corrigiu o excesso. A busca de Resultados ganhou espaço para o ícone. A consulta existente ao TSE exibiu resultados públicos; isso não foi simulado como resultado de Firebase.
- Apoiadores, lideranças e grupos foram inspecionados em desktop escuro com registros fictícios. O badge de paróquia usava vermelho escuro sobre azul; passou a usar a cor crítica clara do tema. A cor computada do badge foi conferida como `rgb(255, 176, 189)`. A navegação já oferecia Conformidade ao administrador, mas a lista de seções permitidas no bootstrap a redirecionava; a seção foi incluída nessa mesma lista administrativa. O menu do perfil de líder fictício continuou limitado a Visão geral, Apoiadores, Rede, Mapa, Agenda e Grupos.
- No Mandato fictício em 390px, Agenda, Propostas, Comunicação, Reembolsos, Alertas e Território tiveram suas entradas revisadas. O calendário conserva scroll interno e células de 44px; Observações ganhou label associado. Comunicação passou a ter h1 quando exibida isoladamente, conservando h2 quando embutida. Território manteve erro explícito da leitura não implementada, sem tratá-lo como ausência factual. Plataforma e o modal Novo cliente foram conferidos com corpo rolável, rótulos e ações; nenhum provisionamento foi executado. Tenant pausado exibiu somente o aviso e a saída, sem operações financeiras.
- Login em 390px foi revisado nos dois temas: campos de 46px, mostrar/ocultar senha de 44 × 44px, nomes acessíveis e persistência de `gc-theme`. Convite ativo/inativo, escolha de apoiador, complemento individual e alternância WhatsApp/CPF no complemento compartilhado foram observados com dados fictícios, sem envio. O convite ganhou h1 e marca visível no celular; escolhas deixam de comprimir a descrição em colunas estreitas. O endereço de comunidade recebeu rótulo associado. A falha do link de grupo apresenta mensagem genérica, sem classificar todo erro como token inválido. Política de privacidade foi inspecionada no tema escuro e teve o identificador de marca adaptado ao contraste do tema.
- A landing foi revisada nos temas claro/escuro em 390px e medida também em 320px, sem overflow global. A aba Agenda da demonstração trocou o painel corretamente. Ações do cabeçalho, antes com 42px, passaram a 44px. Cores claras herdadas da demonstração foram substituídas pelos tokens e metadados compactos passaram ao mínimo de 12px. A política e os fluxos públicos conservam o conteúdo e as ações do domínio.
- As leituras mínimas de módulos na fixture foram ampliadas para vazio/não configurado; operações de banco, envio, autenticação e cadastro continuam bloqueadas. A entrada de rotas foi corrigida para combinar parâmetros sem gerar dois sinais de interrogação. Isso não certifica os contratos de integração nem a autorização real.
- Após os ajustes funcionais desta revisão, **90 regressões direcionadas passaram**, cobrindo apresentação de Campanha/contagens, contraste, rotas, períodos de agenda e finanças, agenda oficial, alertas, histórico e UI de Emendas. O runner foi executado fora da restrição de subprocessos: a execução confinada havia reportado somente arquivos, sem detalhar os casos; essa execução não foi usada para a contagem. Os builds de frontend/Functions e fixtures passaram novamente, com o aviso de tamanho de bundle já existente. Depois dos ajustes finais de CSS, passaram o build frontend com configuração sintética, os dois projetos de tipos, lint, documentação e diff. O conteúdo legal estático permaneceu igual ao HEAD; tokens públicos idênticos e marcadores de fixtures ausentes do build publicado foram reconferidos.
- Nenhum arquivo de Functions, regra de Firestore/Storage, lockfile, credencial ou contrato de gravação foi alterado. Não houve commit, push, deploy, mensagem real ou aceite da migração completa. Persistem a matriz autenticada real, leitor de tela, zoom 200%, impressão e estados ainda não exercitados.

### Continuação — contraste, teclado, cenários e paginação

- A seleção simples foi aberta com seta, alterada para 2025 e confirmada com Enter; o foco retornou ao acionador. Na múltipla, 2025 foi acrescentado sem remover 2026, a opção desabilitada permaneceu indisponível e Escape devolveu foco. Switch respondeu a Espaço e radio às setas. Label, `aria-describedby` e `aria-invalid` do campo com erro foram conferidos no DOM. O diálogo foi aberto por Enter e manteve o foco dentro dele durante Tab; Escape retornou ao botão de abertura.
- O catálogo e o diálogo foram conferidos nos temas claro/escuro com área útil de 640 × 512px. O diálogo mediu 384 × 480px, com corpo de 276px para 662px de conteúdo, sem esconder fechamento e rodapé. Em 390px, as larguras do documento ficaram em 380px. Essa conferência cobre reflow; zoom nativo de 200% permanece pendente.
- Erro de fonte foi exercitado em Acompanhamento, Beneficiários, Dashboard e Central: os indicadores e contagens sem resposta permaneceram indisponíveis. Vazio de acompanhamento e consulta sem vínculos, filtro sem correspondência e identificação parcial de 2025 foram observados. A Central manteve o aviso “Cobertura parcial” da Câmara no tema escuro e as contagens individuais, sem marcar leitura nem enviar mensagens.
- A primeira fixture vazia continha resumo positivo incompatível com a lista sem vínculos e reutilizava cache de sessão de outro cenário. As respostas mínimas foram corrigidas, e cada cenário passou a usar tenant fictício próprio. A repetição mostrou os seis indicadores como “Não informado”, sem transformar ausência em zero. Cache e autorização de produção permaneceram inalterados. As entradas de desenvolvimento também desmontam a raiz no descarte por HMR para evitar montagem duplicada durante a revisão.
- A análise dos controles encontrou bordas de identificação com contraste insuficiente e cores de erro/sucesso que falhavam nos extremos dos gradientes. Foram criados tokens de borda de controle e estado, mantendo divisórias decorativas suaves. Bordas calculadas alcançaram mínimo de 3,279:1 no claro e 3,205:1 no escuro; foco ≥3:1 e texto/estados ≥4,5:1. Os preenchimentos e bordas computados de campos, radio, checkbox e switch foram conferidos no catálogo; as áreas adicionais de ponteiro chegam a 44px. As capturas desta rodada ficam em `.local/biblioteca-2-acceptance/`.
- O template de produção gerou três relatórios inteiramente fictícios: claro, escuro com oito emendas e descrições extensas, e vazio. WeasyPrint 70 renderizou 2/6/2 páginas A4; MuPDF rasterizou todas as páginas para inspeção, pois o Poppler empacotado exige glibc 2.38 indisponível no host. Corrigiram-se legenda violeta e selos abaixo de 4,5:1, título órfão e comparação financeira dividida entre páginas. Nova renderização mostrou cada comparação completa e títulos junto do conteúdo; nenhum texto saiu das margens, o valor R$ 123.456.789.012,34 permaneceu legível, e zero, indisponível, anos ausentes e fontes continuaram explícitos. Artefatos locais em `.local/biblioteca-2-print-review/`; dependências de renderização ficaram somente em `/tmp/b2-pdf-deps`.
- Passaram oito testes direcionados de contraste e relatório, os dois projetos TypeScript, lint e builds de frontend/fixtures. As verificações do relatório preservam recorte, dados, opções e múltiplos anos, além de medir texto e selos sobre seus fundos compostos nos dois temas. A suíte completa de 652 casos citada acima é da revisão anterior; ela não foi repetida nesta rodada.
- Limites confirmados: só o navegador interno ficou disponível, sem sessão real de cliente e sem aplicativos nativos. Atalhos de zoom e impressão não alteraram o viewport nem abriram diálogo nativo. Leitor de tela, zoom nativo de 200%, impressão no navegador, matriz de perfis reais e estados de domínio ainda não exercitados seguem sem aceite. Não houve pedido de nova permissão para continuar, nem commit, push, deploy ou envio real.

### Continuação — campos restantes e identidade da Agenda

- Auditoria local de nomes em controles visíveis cobriu Configurações, Financeiro, Pesquisa, Meu Resultado, Pagamentos, Conformidade, Apoiadores, Lideranças, Grupos, Agenda e Estratégias. Encontrou três textareas sem nome em Estratégias, o link do grupo sem label e o período da Agenda sem nome persistente. Os nomes foram associados; o campo de conversa do candidato em Instagram também recebeu nome, por inspeção estática do estado conectado. Essa auditoria de DOM/árvore acessível não substitui leitor de tela.
- Em 1280px, as ações de Lideranças levavam a largura do documento a 1304px. A quebra da linha de ações corrigiu a largura para 1270px. Lideranças, Grupos e Nova estratégia foram repetidos em 390px: 380px de documento e nenhum controle visível sem nome na auditoria local. Estratégias e Nova estratégia também foram repetidas em desktop após a associação dos nomes.
- A Agenda mostrava “Ulissis” para o cliente fictício. O título, a descrição e o diálogo de evento passaram a receber o nome da marca fornecida pelo shell; o fallback é “candidato”. A tela isolada mantém h1 após escolher a agenda; a composição diária de Mandato preserva h2. O seletor passou a exibir “Próximos compromissos” ou “Compromissos passados”, sem mudar os valores internos. No navegador, a agenda e o diálogo apresentaram “Cliente fictício”; os campos do evento, inclusive Observações e endereço de comunidade somente leitura, tiveram nomes acessíveis. O formulário foi fechado sem salvar.
- Passaram **85 testes direcionados** de apresentação de Campanha/Agenda, períodos, UI de Emendas e contraste/relatório, incluindo a regressão da identidade fornecida e do fallback genérico. Essa seleção inclui os oito casos de contraste/relatório já citados; as contagens não devem ser somadas. Após os últimos ajustes passaram os tipos do frontend e catálogo, builds de frontend e fixtures, lint, documentação e diff. O build publicado continuou sem marcadores da prévia, com tokens públicos idênticos à fonte e aviso de bundle grande já existente. A captura de Lideranças móvel está em `.local/biblioteca-2-acceptance/lideres-390-claro.jpg`. Os limites externos de aceite continuam os mesmos.

## 2026-11-25 — Amostras do ensaio do DOU

- No terminal local com Node.js 24, `node scripts/dou-homologacao.mjs --once --date=2026-11-24` encontrou a regular 220 e as extras 220-A e 220-B e abriu um artigo de cada edição. O índice devolveu 400 publicações regulares e 25 extras. O comando saiu com código 0.
- Um ciclo local com a data corrente encontrou a regular 221 e registrou ausência explícita de extra no momento da consulta. Os três testes de `node --test tests/dou-homologacao.test.mjs` cobriram repetição entre ciclos, aparecimento de extra após uma consulta vazia e leitura parcial.
- Pendências de aceite: executar os dois ciclos reais no host de homologação e verificar a cobertura além da resposta observada no índice.

## 2026-11-22 — Limpeza local de filtros e datas nas coletivas

- Na tela React real, “Limpar filtros” redefine facetas e datas e preserva “Somente com pagamentos registrados”. A regressão confere as duas buscas já feitas, seus parâmetros e a ausência de uma terceira. O intervalo das coletivas inclui o dia dos limites e exclui emendas com data nula ou ausente quando qualquer limite está preenchido.
- Passaram 32 testes direcionados de frontend, 21 cenários no Chrome, TypeScript direcionado, build frontend isolado, lint com avisos, documentação e diff. O TypeScript global reproduziu os mesmos 17 diagnósticos preexistentes nos módulos de WhatsApp.
- As duas regressões reproduziram os achados no Chrome usando as versões anteriores dos componentes. Os resultados e o delta reaplicável ficam em `.local/fns-visual-review-final/`. A comparação dos 158 arquivos versionados de Functions com o HEAD `07a69e8` confirma igualdade byte a byte.

## 2026-11-22 — Hierarquia visual com as Functions idênticas ao HEAD

- Os quatro arquivos de backend e testes que ainda divergiam foram restaurados ao commit `07a69e826684b7891b72eff749ea16ca8979b98f`. `git diff --quiet HEAD -- functions` retornou 0 e `git diff --name-only HEAD -- functions` retornou vazio. Os hashes dos arquivos versionados de Functions coincidem com os blobs do HEAD.
- Os quatro autocompletes e o intervalo de datas filtram somente o que já foi carregado. O ensaio no Chrome confirmou zero chamadas ao aplicar e limpar esses controles locais e verificou os campos originais enviados para paginação e pagamentos registrados. Os cards, a expansão FNS, os temas e as regressões do modal passaram.
- Passaram 32 testes de frontend, 52 de backend e 20 cenários no Chrome, além do TypeScript direcionado, dos builds isolados, do lint com avisos, da documentação e do diff. O TypeScript global manteve os mesmos 17 diagnósticos preexistentes nos módulos de WhatsApp. Os logs, os hashes e os patches reaplicados ficam em `.local/fns-visual-head/`. A verificação foi local e usou dados fictícios.

## 2026-11-22 — Hierarquia visual com filtros locais de emendas

- O backend e seus testes coincidem byte a byte com a cópia anterior à hierarquia sobre `07a69e8`. A coleta pública do Portal da Transparência, Transferegov, Planejamento e FNS e o complemento SIOP mantêm seus conectores e contratos. O recorte visual usa apenas as emendas recebidas da página. O total da consulta e a contagem local de itens exibidos são apresentados separadamente.
- Passaram 31 testes direcionados de frontend, 56 testes direcionados de backend, TypeScript dos arquivos da entrega e builds isolados do frontend e das Functions. O build frontend usou configuração Firebase pública sintética e manteve o aviso de chunks grandes. O lint passou com avisos. A checagem TypeScript global reproduziu os mesmos 17 diagnósticos preexistentes em três arquivos do WhatsApp.
- Passaram 20 cenários em Chrome com a tela real e Callables fictícias. O teste de autocomplete registrou zero novas chamadas ao aplicar ou limpar os quatro filtros. Paginação, pagamento e datas conservaram os campos da consulta existente. A expansão da proposta FNS e as regressões de foco e carregamento foram verificadas em desktop e celular, com temas claro e escuro.
- O manifesto SHA-256, os patches reproduzíveis e os logs ficam em `.local/fns-visual-only/`. A conferência foi local com dados fictícios. O runtime da aplicação e os dados remotos ficaram fora da validação.

## 2026-11-22 — Correções P2/P3 da revisão do modal de emendas

- Delta restrito à revisão independente, sobre a entrega de UI `5ec2f32129c6345d119cc7ec334bff17fe07752b7706d6894d111b10a5773a7b`. O pacote anterior, preimages e evidências permanecem imutáveis. Somente dois arquivos de produto mudam: invalidação/retorno de foco em `app/amendments-view.tsx` e propagação de disabled em `app/amendment-report-autocomplete.tsx`; backend/contrato, integração pública e runtime não foram alterados.
- P2-1: invalidar/fechar detalhes libera imediatamente apenas sua ocupação e preserva a geração que rejeita sucesso/erro tardios. Uma resposta cancelada não reabre o modal nem preenche cache; a conclusão antiga não libera uma consulta nova. P2-2: guarda o acionador antes de desabilitá-lo e usa `finalFocus` do diálogo existente, com verificação de conexão, escopo/filtros/página e indisponibilidade do elemento. P3: input recebe disabled nativo e aria-disabled, propagando também a indisponibilidade ao acionador do autocomplete.
- Node22.21.1: 28/28 testes direcionados de frontend, TypeScript direcionado, build frontend isolado, lint e documentação passaram. Build usou configuração pública sintética e saída própria, sem substituir artefatos do runtime; permanece o aviso de chunks grandes e avisos de lint preexistentes. Backend não foi recompilado porque não mudou.
- `node tests/amendment-report-dialog.browser.mjs`: 14/14 regressões no componente React real passaram. Cobrem fechamento durante carga em desktop/mobile, sucesso/erro posteriores, nova consulta pendente, foco na primeira carga/cache, erro ativo, acionador de operação, inputs/acionadores nativos e ARIA, descarte por tenant/ano/página. Sem erros JavaScript/console ou requests inesperados; arquivos interceptados localmente, sem iniciar serviços de aplicação.
- O mesmo roteiro com `AMENDMENT_DIALOG_BASELINE=1` carrega as preimages antigas em compilação isolada e falha em 13/14 cenários, reproduzindo os três achados e seus efeitos de bloqueio. São cenários derivados dos achados, não treze defeitos distintos. As tentativas preliminares ajustaram seletores para inspecionar controles sob o modal inerte e diferenciar a vista de registro, que não usa o skeleton da emenda; os resultados finais usam o mesmo roteiro para baseline e correção.
- Evidências e delta reprodutível em `.local/fns-hierarchy-review-fixes/`. Sem commit, push, deploy, coleta/escrita remota, operação de runtime ou alteração de arquivos alheios. Pronto para rechecagem independente; o relatório não é aceite.


## 2026-11-22 — Hierarquia e autocomplete das emendas por fontes públicas

- Implementação local na `feat/fns-fontes-publicas`, sobre HEAD `07a69e8`, preservando as alterações anteriores do worktree. A referência `/tmp/cas-chat-images-S3wpJC/...html` estava ausente; foi lida a cópia local de mesmo nome em Downloads (106498 bytes, SHA-256 `b1e7df6565c833aa213c81058ffa49da4ac1d1a36b7be9b1c9121361900be22c`). Nenhum número estático do relatório foi incorporado como dado real.
- Cartões por emenda com programa no topo, execução retornada e expansão por beneficiário/operação, indicações separadas e documentos sem somar etapas. Fonte+ID precede CNPJ; conflitos de identidade e variantes ficam explícitos. Botões nativos Ver detalhes reutilizam modal/breadcrumb/cache; todas as observações e referências de documentos/cálculo/eventos do registro permanecem disponíveis. Referências textuais não são contadas como pessoas distintas. Tokens, labels e campos responsivos respeitam os dois temas.
- Autocomplete de programa, ação, município/localidade e órgão, com busca normalizada, teclado, vazio e limpeza. Escape/sair do campo restaura a seleção confirmada. Ação/localidade acrescentam contrato de leitura `reportFilterVersion: 1`, opções do acervo autorizado antes da paginação e eco dos filtros, sem coleta ou persistência adicional. Favorecido de execução, entidade e CNPJ não viram município. Recortes individuais não exibem conflitos coletivos ocultos.
- Node.js 22.21.1: 27/27 testes direcionados de frontend e 22/22 de backend passaram; TypeScript direcionado sem erros. Backend compilado em saída isolada, sem substituir `functions/lib`. Frontend compilado pelo comando canônico com `--outDir` isolado e configuração pública sintética apenas para build; o ambiente não tinha `VITE_FIREBASE_CONFIG`. Isso não valida a identidade/API key HML. Lint sem erros, mantendo avisos anteriores; documentação e diff verificados. Permanece o aviso de chunks grandes.
- Chrome com tela real e Callables fictícias: seis grupos de verificações cobrem página posterior, combinação/vazio/limpeza, setas/Enter/Escape, modal por Enter/Espaço, cache, variantes e seus dois documentos, filtros/tenant com respostas fora de ordem. Oito combinações de tema e largura (1440/768/390/320) ficaram sem overflow; contraste medido de texto/rótulo/estado acima de 4,5:1. Sem exceções ou erros de console. Os arquivos são interceptados pelo navegador, sem abrir servidor/porta de aplicação e sem tráfego remoto.
- Logs, capturas, preimages, mapa da referência e delta próprio em `.local/fns-hierarchy-ui/`. A compilação e os ensaios finais não iniciaram nem reiniciaram serviços da aplicação/Functions, não fizeram coleta/escrita remota e não tocaram configurações, launchers, CI ou coletores FNS/públicos. Sem commit, push, deploy ou publicação. Integração autenticada/live e aplicação do novo contrato ao runtime são verificações posteriores do responsável pelo ambiente.


Este arquivo indexa evidências datadas. A especificação vigente está nos documentos de módulo; uma validação antiga não garante o estado atual.

## 2026-11-12 — Deploy manual no Firebase de produção

- Ambiente: Windows, branch `codex/emendas-cache-fontes-ux`, HEAD `538d710`, com alterações locais de emendas ainda não commitadas; projeto `campanha-ulissis-lima`.
- Verificações locais: lint sem erros (com avisos), `node scripts/check-docs.mjs` aprovado, 42 testes de configuração de deploy aprovados e `node scripts/validate-local.mjs` aprovado (300 testes unitários, 45 de integração com emuladores, build das Functions e do frontend). O frontend foi novamente compilado com `VITE_DEPLOY_ENVIRONMENT=producao` e configuração pública explícita do projeto de produção.
- Publicação: regras e índices do Firestore, 28 Functions presentes no código local e os sites Hosting `campanha-ulissis-lima` e `gerenciador-campanha-mandato`. A primeira tentativa conjunta parou porque duas Functions remotas ausentes do código local exigiam confirmação de exclusão. A publicação seletiva preservou `instagramAnalytics` e `instagramOAuthCallback`.
- A atualização de `processWeekdayMassAuditBatch` exigiu uma correção transitória somente em `node_modules/firebase-tools/lib/gcp/cloudtasks.js`: tratar como lista vazia uma política IAM de Cloud Tasks retornada sem `bindings`. A tentativa isolada posterior concluiu com sucesso. O código versionado do projeto não foi alterado por essa correção do CLI.
- Pós-deploy: `/emendas` retornou HTTP 200 nos dois domínios `web.app`; o SHA-256 do `painel.html` servido em ambos correspondeu ao arquivo local `firebase-dist/painel.html`. `functions:list` mostrou `manageAmendments`, `pollAmendments` e `processWeekdayMassAuditBatch` ativos, além das duas Functions antigas preservadas.
- Limitações: não foi executado fluxo autenticado no navegador nem operação real de busca de emendas após o deploy. Não houve commit ou push; a publicação inclui alterações locais ainda não registradas em Git.

## 2026-10-31 — Estrutura documental

- Criado índice canônico da documentação.
- Separadas especificação, decisão arquitetural e evidência histórica.
- Registradas decisões iniciais sobre fonte de verdade, tenant e confirmação financeira.
- Adicionado `npm run check:docs` para verificar documentos canônicos e links locais.
- Configurado GitBook com raiz em `docs/`, página inicial e navegação explícita em `SUMMARY.md`.

## 2026-11-12 — Roteamento e carregamento inicial do frontend

- Ambiente: build e preview locais, sem deploy.
- Escopo: React Router, links diretos, chunks tardios, escopo de listeners e cache do Hosting.
- Procedimento: build Vite de produção, `tests/app-routes.test.mjs`, smoke headless no Edge para `/` e `/emendas`, e medição pela Navigation/Performance API.
- Resultado: build aprovado; 3 testes específicos aprovados; nenhum erro no console do preview. O bundle inicial passou de 1.828,78 kB/512,36 kB gzip para 1.219,60 kB/360,53 kB gzip, redução aproximada de 29,6% no gzip. Na rota `/`, o preview local mediu TTFB de 60,6 ms, FCP de 1.220 ms e LCP de 1.408 ms. O link direto `/emendas`, sem sessão, exibiu corretamente o login e não gerou erro no console. Na suíte ampla, 188 de 189 testes passaram; o único arquivo que não executou depende do binário `openssl`, ausente no ambiente.
- Avaliação Next.js: um protótipo isolado e ignorado pelo Git usou Next.js 16.4.6 com App Router e exportação estática. O build de três rotas estáticas passou em 29,9 s e produziu aproximadamente 181,8 kB gzip de JavaScript somando todos os chunks, mas sem Firebase, autenticação ou telas reais. A comparação não demonstrou ganho que justifique migrar o produto; React Router e divisão de chunks preservam a arquitetura vigente com risco menor.
- Limitações: as métricas são locais, em uma execução headless, e não substituem RUM nem medição pós-deploy. A produção não recebeu a nova política de cache porque nenhum deploy foi solicitado. O protótipo Next mede somente o custo mínimo do framework, não uma migração funcional.

## 2026-11-09 — Validação local da implementação de CI/CD

- Ambiente: Linux/Nix local, branch `feat/ci-cd`, alterações de CI/CD ainda não commitadas.
- Toolchain: Node.js `22.23.4`, npm `10.9.9`, OpenJDK `21.0.12.1`; repetição dos testes com OpenSSL `3.6.5` disponível no `PATH`.
- Escopo: instalação pelos dois lockfiles, lint, documentação, builds, testes unitários, integração Firestore e proteções da configuração de deploy.
- Dados: projeto fictício `demo-campanha-bb` no emulador; nenhum deploy ou teste bancário externo executado.

| Procedimento | Resultado | Evidência |
| --- | --- | --- |
| `npm ci` | aprovado | 1.256 pacotes instalados; lockfile inalterado |
| `npm --prefix functions ci` | aprovado | 285 pacotes instalados; lockfile inalterado |
| `npm run lint` | aprovado com avisos | 49 warnings, nenhum erro |
| `npm run check:docs` | aprovado | estrutura canônica e links locais válidos |
| `npm run check:deploy` | aprovado | frontend Vite e TypeScript de Functions compilados; aviso não fatal de chunks maiores que 500 kB |
| `npm run test:unit` com OpenSSL | falhou | 155 testes reportados: 154 aprovados, 1 falhou ao carregar o arquivo de certificados |
| `npm run test:integration` com OpenSSL | falhou | 39 testes: 38 aprovados, 1 falhou; emulador iniciado e encerrado corretamente |
| `npm run test:ci-config` após revisão | aprovado | 42 testes das proteções e geração de configuração de deploy |
| `actionlint .github/workflows/ci-deploy.yml` | aprovado | actionlint `1.7.12`, sem achados |
| Diagnósticos do editor | aprovado na revisão | nenhum diagnóstico reportado |

### Bloqueios encontrados

1. **Certificado legado:** `functions/test/certificate-settings.test.cjs` executa OpenSSL para gerar `legacy.pfx` com `PBE-SHA1-RC2-40` e `PBE-SHA1-3DES`. Na primeira execução faltava o binário (`ENOENT`). Com OpenSSL instalado, a geração ainda termina com código 1. O teste suprime stderr, portanto a causa exata de configuração/provider não foi confirmada. O arquivo falha antes de registrar todos os seus cenários; a contagem reportada não representa todos os casos pretendidos. Investigar compatibilidade da fixture com o OpenSSL utilizado, preservando a cobertura de RC2 e de identidade do certificado.
2. **Emendas:** `functions/test/amendments-auth-handler.test.cjs`, cenário `monitor de todos os mandatos isola ano indisponível e estabelece baseline sem alertas antigos`, retorna `UF do parlamentar não está configurada no cliente.` durante a sincronização. Investigar a preparação do tenant e o contrato da sincronização antes de alterar a regra ou o cenário.

Nenhum teste foi removido, ignorado ou enfraquecido para tornar o pipeline verde. Os arquivos desses testes não foram alterados nesta implementação. O CI deve continuar bloqueando a publicação enquanto essas falhas persistirem.

### Avisos e limites

- O relatório automático do npm na instalação apontou 59 vulnerabilidades na raiz (2 baixas, 28 moderadas, 26 altas, 3 críticas) e 13 em `functions` (9 moderadas, 3 altas, 1 crítica). Esses números são evidência desta instalação, não triagem de explorabilidade. Não foi executado `npm audit fix`; a atualização das dependências exige análise própria.
- O build do frontend não substitui uma checagem TypeScript independente do frontend; o workflow atual compila TypeScript do backend e empacota o frontend.
- Os testes novos de resolução da configuração Firebase estão incluídos em `test:unit`; a falha de certificado é independente deles.
- Não houve execução dos workflows no GitHub, autenticação real por OIDC/WIF, publicação em homologação/produção ou ensaio de recuperação remoto.
- Aprovações, proteção de branches, projeto de homologação, sites e permissões ainda precisam ser configurados externamente. Consulte [CI/CD](ci-cd.md).
- Os logs locais desta execução ficaram em `/tmp/campanha-validation-*.log`; são temporários e não constituem artefatos publicados ou permanentes.

## 2026-11-10 — CI isolado, devenv e confirmação das falhas

- Ambiente: NixOS, branch local `developer`, HEAD `facd89a`, com alterações locais de CI/documentação/devenv ainda não commitadas.
- O job `deploy` foi explicitamente desativado com `if: ${{ false }}`. Os dois jobs de validação e a dependência `needs: [validate, integration]` foram preservados. Mesmo um CI verde não habilita publicação nesta etapa.
- Toolchain fornecida pelo `devenv.nix`: Node.js `22.23.4`, npm `10.9.9`, OpenJDK headless `21.0.12.1`, OpenSSL `3.5.9` e actionlint. Todas as validações da tabela foram executadas por `devenv shell`, sem complementar ferramentas por um shell Nix separado.
- Dados de integração: emulador Firestore, projeto fictício `demo-campanha-bb`. Nenhum deploy executado.

| Procedimento | Resultado | Evidência |
| --- | --- | --- |
| `npm ci` | aprovado | 1.256 pacotes; lockfile inalterado |
| `npm --prefix functions ci` | aprovado | 285 pacotes; lockfile inalterado |
| `npm run test:ci-config` | aprovado | 42 aprovados, nenhum falhou |
| `npm run lint` | aprovado com avisos | 49 warnings, nenhum erro |
| `npm run check:docs` | aprovado | documentos canônicos e links locais válidos |
| `npm run check:deploy` | aprovado | frontend e Functions compilados; aviso de chunks maiores que 500 kB |
| `npm run test:unit` | falhou | 155 reportados: 154 aprovados, 1 falhou na geração de `legacy.pfx` |
| `npm run test:integration` | falhou | 39 testes: 38 aprovados, 1 falhou por UF não configurada; emulador encerrado corretamente |
| actionlint com exceção específica | aprovado | `actionlint -ignore 'constant expression "false" in condition' .github/workflows/ci-deploy.yml`; somente o aviso da trava deliberada do CD é filtrado |

### Comparação com a base

Antes do ajuste do devenv, os dois arquivos problemáticos também foram executados na revisão atual `facd89a` e em uma cópia isolada de `3b354de` (base comum com a `main` local), extraída em `/tmp`, sem trocar a branch de trabalho. Foram usadas as mesmas dependências dos lockfiles inalterados e a mesma toolchain em ambas: Node.js `22.23.4`, Java `21.0.12.1` e OpenSSL `3.6.5`, complementadas temporariamente via Nix a partir do devenv que ainda estava incompleto.

- `certificate-settings.test.cjs`: ambas as revisões falham no comando OpenSSL de geração de `legacy.pfx`, linha 19. A causa exata continua pendente; stderr é suprimido pelo teste.
- `amendments-auth-handler.test.cjs`: ambas reportam 1 cenário aprovado e 1 falho, com `UF do parlamentar não está configurada no cliente.` em `programUf`/`syncPrograms`.
- Todo o diretório `functions`, ambos os lockfiles e `firebase.test.json` estão inalterados entre a base e a implementação de CI/CD.

Isso confirma que as duas falhas são reproduzíveis na base e não foram introduzidas pelas mudanças de CI/CD. As correções ficam para uma etapa própria, sem enfraquecer o CI nesta entrega.

### Limitações e pendências

- A execução agregada local continuou para os demais comandos depois de uma falha apenas para coletar evidências; seu resultado final foi código 1. O workflow continua falhando normalmente nos testes, sem `continue-on-error`.
- Sem a exceção específica, actionlint acusa a condição constante `false` do deploy. Essa condição é deliberada e não foi substituída por uma variável externa que pudesse reativar publicação acidentalmente.
- Instalação novamente reportou 59 vulnerabilidades na raiz e 13 em Functions; não houve triagem nem `npm audit fix`.
- Não houve push, criação de PR, execução remota, alteração de proteção de branches/environments ou autenticação de deploy. GitHub CLI não está disponível no devenv. É necessário publicar as alterações mediante autorização, conferir os dois checks no GitHub e então configurar sua exigência conforme a política do repositório.
- Como os testes continuam vermelhos, tornar os checks obrigatórios bloqueará merges até que as correções sejam integradas; não contornar removendo testes ou dependências do deploy.
- Logs locais em `/tmp/campanha-ci-*.log`, temporários. O build não substitui checagem TypeScript independente do frontend.

## 2026-11-10 — Resolução local da integração do assistente com developer

- Ambiente: NixOS, `devenv shell`, Node.js `22.23.4` e npm `10.9.9`.
- Revisões: branch `integracao-assistente-virtual` em `6fba623`, integrando `origin/developer` em `54f6187` com `git merge --no-commit --no-ff`. Evidência obtida antes de commit/push da resolução.
- Conflitos resolvidos: `.gitignore` mantém os dois conjuntos de arquivos locais/gerados; `AmendmentRow` mantém `actionCode` e os novos campos financeiros/cobertura; `amendments.ts` mantém tanto `paymentDateCache` quanto `programUf`, além de programas, cache, preservação parcial e deduplicação de notificações.
- Workflow preservado com deploy explicitamente desativado. Nenhum teste foi editado manualmente para contornar falhas; o Git também combinou automaticamente as adições de ambos os lados em `amendment-documents.test.cjs`.

| Procedimento | Resultado | Evidência |
| --- | --- | --- |
| Instalações `npm ci` na raiz e em Functions | aprovado | dependências reinstaladas pelos lockfiles integrados |
| `npm run test:ci-config` | aprovado | 42 testes |
| `npm run lint` | aprovado com avisos | 62 warnings, nenhum erro |
| `npm run check:docs` | aprovado | documentos e links locais válidos |
| `npm run check:deploy` | aprovado | frontend e Functions compilados |
| `npm run build:mandatoprime` | aprovado | frontend e empacotamento da landing page |
| `npm run test:unit` | falhou | 244 reportados: 243 aprovados, falha conhecida de geração de `legacy.pfx` |
| `npm run test:integration` | falhou | 45 testes: 43 aprovados, 2 falharam por UF ausente |
| actionlint com exceção específica da trava de CD | aprovado | nenhum outro achado |

Os dois cenários de integração que falham são `monitor de todos os mandatos isola ano indisponível e estabelece baseline sem alertas antigos` e `payment notifications preserve read state on repeated events and carry the official date`. O segundo é novo na branch do assistente e também cria tenant sem UF. A combinação preserva o fluxo de programas de developer e confirma que a nova branch não corrigia essa causa: `programUf` continua sendo chamado antes do `try` em `syncPrograms`.

Limitações: unitários e integração foram executados com um preload temporário em `NODE_OPTIONS` que bloqueia `fetch` para hosts externos; isso evita consultar APIs reais com credenciais de teste. Testes que fornecem seus próprios mocks continuam usando-os. Firestore executado apenas no emulador, projeto `demo-campanha-bb`. Não foi validado o contrato das APIs governamentais reais nem o CI remoto. Nenhum deploy, commit ou push foi feito nesta validação. Logs temporários em `/tmp/campanha-merge-*.log`.

## Registros anteriores preservados

- [Emendas e pesquisa legislativa](emendas-e-pesquisa-legislativa.md): implementações, testes e verificações externas de outubro de 2026.
- [Fontes públicas do mandato](mandato-fontes-publicas.md): verificações de propostas e comunicação.
- [Layout e histórico do mandato](mandato-layout.md): validações de interface, mapas, fotos e histórico eleitoral.

Esses arquivos contêm detalhes úteis de execução e contexto. Regras permanentes extraídas deles estão resumidas nos documentos normativos de módulo.

## Modelo de entrada

```markdown
## AAAA-MM-DD — título

- Ambiente: local, homologação ou produção.
- Versão/commit: identificador, quando disponível.
- Escopo: componentes e integrações testados.
- Procedimento: comandos ou cenário executado.
- Resultado: aprovado, parcial ou falhou.
- Limitações: o que não foi testado ou depende de terceiro.
- Dados: somente identificadores não sensíveis.
```

## 2026-11-23 — Transplante do protótipo de Emendas

- Interface limitada ao dashboard e à consulta expansível, com HTML/CSS de `prototypes/amendments-neural-dashboard.html` transpostos para React. Backend, regras e contratos Callable não foram alterados nesta entrega.
- `npm run build:firebase` aprovado com Node 22.21.1 e configuração pública HML já existente, sem publicação. `npm --prefix functions run build` aprovado no início de `npm run test:unit`.
- `npm run lint` aprovado com avisos em arquivos fora desta alteração; `npm run check:docs` aprovado.
- `node --test tests/amendments-ui.test.mjs tests/amendment-card-program.test.mjs`: 35 testes aprovados.
- `node tests/amendments-prototype.browser.mjs`: aprovado com transporte isolado e dados fictícios; paginação completa, totais independentes da página e filtros, expansão nativa, troca de exercício, coletivas e ausência de overflow global em 1440/390/320px. Capturas da implementação e do HTML de referência foram comparadas em desktop e celular. Essa validação não comprova os dados remotos do tenant.
- Acesso à página real `http://127.0.0.1:5175/emendas` confirmou a tela de autenticação. A sessão de navegador usada no teste não estava autenticada; não foi possível validar o tenant real visualmente.
- Suíte geral: 517 testes, 508 aprovados e 9 falhas fora dos arquivos alterados nesta entrega: chave do cache, revisão de credenciais, eleições gerais, configuração do demo e cinco testes de configuração Firebase. A checagem TypeScript geral também aponta 17 erros de tipo `unknown` nos módulos WhatsApp election/history/vote-origin; nenhum erro nos arquivos desta entrega.
- Sem commit, push ou deploy.

### Complemento — legibilidade dos cards e configuração SIOP

- Ampliadas as fontes de títulos, metadados, valores, resumo e tabelas dos cards. Em telas até 380px, os indicadores usam uma coluna para preservar a leitura dos valores completos.
- Adicionado bloco recolhível de acesso SIOP com os contratos existentes `state`, `save` e `sync`, controle de revisão, CPF/senha ou token, máscaras de presença e limpeza dos campos ao fechar/salvar. Nenhuma credencial real foi cadastrada nesta validação.
- Navegador isolado aprovado em 1440/390/320px, incluindo gravação fictícia por CPF/senha, troca para token, preservação por campo vazio sem envio da máscara e atualização no exercício selecionado. O transporte foi interceptado integralmente.
- 35 testes de interface/projeção e 5 testes do contrato de autenticação SIOP aprovados; build frontend, lint e documentação aprovados. A validação real autenticada continua dependente da sessão do tenant.

### Complemento — ativação SIOP e estado do snapshot

- O estado exibido do SIOP passa a combinar metadados atuais de configuração com o último retrato coletado. Credencial cadastrada em modo enriquecido com retrato `not_configured` mostra “Acesso salvo · atualizar fontes”; isso não confirma login ou coleta. O modo público continua identificado como complemento desativado, e erros de coleta não viram sucesso.
- Metadados de presença/revisão são lidos na entrada da área, sem recuperar segredos no frontend. Salvar e atualizar propagam os metadados devolvidos pelo contrato existente.
- 36 testes focados e o teste de navegador isolado aprovados, incluindo alteração do indicador após gravação fictícia. Build frontend, lint e documentação aprovados. Sem alteração de configuração real, backend ou publicação.

### Complemento — propostas vigentes na expansão

- A expansão dos cards individuais passa a consumir `unifiedDetails`, contrato existente que consulta propostas/instrumentos de Parcerias não necessariamente presentes no snapshot materializado. A projeção financeira retornada atualiza somente Propostas vigentes do card; totais do dashboard não misturam o resultado individual com o escopo completo.
- Número da proposta e parcela atribuída à emenda aparecem separadamente do valor global. A consulta mantém cache somente em memória por tenant/exercício/emenda/revisão, reutiliza resultados ao reabrir e invalida ao atualizar ou trocar escopo/configuração. Falha preserva o retrato e oferece nova tentativa. Nenhum backend ou modal foi adicionado.
- 55 testes focados aprovados, incluindo projeção financeira e apresentação. Navegador isolado aprovado em desktop/celular, com proposta fictícia ausente do snapshot adicionada pela consulta individual, valor global separado, total do panorama estável e reutilização da consulta. Build, lint e documentação aprovados. A emenda real relatada ainda não foi identificada pelo usuário.

### Complemento — FNS com múltiplos beneficiários

- Diagnóstico somente leitura do estado HML e reprodução com orçamento HTTP zero identificaram rejeição anterior à coleta: a emenda afetada possuía 19 CNPJs oficialmente indicados, excedendo o antigo limite de dez. Nenhuma credencial, CNPJ ou resposta bruta foi registrada nesta evidência.
- O conector aceita até cem beneficiários oficiais por emenda, mantendo os orçamentos de requisições/tempo/bytes, validação de autoria/CNPJ e checkpoints existentes. Limites de beneficiários/grupos/propostas agora recebem classificação segura `RESPONSE_LIMIT_EXCEEDED`, sem falha genérica. Não há confirmação financeira ou ausência inferida por coleta incompleta.
- 29 testes FNS/setoriais aprovados, incluindo duas etapas de retomada para 19 beneficiários, reaproveitamento de vinte respostas sem novo HTTP e bloqueio seguro acima de cem. Build das Functions, lint, documentação e `git diff --check` aprovados.
- Serviço Functions local reconstruído e reiniciado. Container saudável, preflight Callable HTTP 204 e reprodução no runtime novo confirmaram que 19 beneficiários passam à etapa de orçamento/continuação, sem HTTP externo. Nenhuma coleta real completa ou atualização do snapshot HML foi executada nesta verificação; a próxima ação Atualizar fontes usará a correção. Sem deploy remoto, commit ou push.

### Complemento — escopo de beneficiários conforme cada emenda

- Por orientação do usuário, foi removido também o teto fixo de cem CNPJs. O aceite considera o conjunto de beneficiários oficialmente vinculados à emenda; não existe corte administrativo por quantidade de beneficiários.
- Permanecem os limites operacionais por execução/resposta, a validação de vínculo, a cobertura parcial, os checkpoints e a retomada. Os limites técnicos de descoberta por beneficiário continuam documentados em Integrações; esta mudança não afirma cobertura irrestrita do portal.
- 29 testes focados aprovados, incluindo aceite de conjuntos fictícios com 1, 19, 101 e 251 vínculos e adiamento por orçamento, sem chamadas HTTP quando não há orçamento. O teste de 19 beneficiários conserva a retomada em duas etapas sem repetir as respostas anteriores. Build das Functions, lint e documentação aprovados.

## 2026-11-24 — Materialização e aceitação dos cards de Emendas

- Referências: snapshot sanitizado criado em `2026-11-24T09:43:32.219Z` e relatório HTML de Emendas fornecido pelo usuário. O HTML definiu composição e checklist; seus valores e situações não foram importados. Alterações locais anteriores foram preservadas.
- Parcerias agora materializa distribuição, proposta e instrumento durante a coleta, com ID interno, número público quando relacionado oficialmente, papel, documento, situação, data e parcela atribuída. A leitura compatível do esquema 1 recalcula a projeção preservada sem rede/escrita. A expansão complementa operações e não recalcula os indicadores do card.
- Regressão 012 confirmada no retrato de revisão: dotação/indicação de R$ 4.260.000, empenhado de R$ 3.910.000, sem indicação e excesso iguais a zero, indicado ainda não empenhado de R$ 350.000. As duas indicações de R$ 200.000 permanecem em GND distintos. Na 006, dotação/indicação de R$ 430.000 e excesso zero; o acréscimo histórico do HTML não foi importado.
- Reconciliação pública somente leitura concluída às `2026-11-24T10:28:11.421Z`: 29 consultas dirigidas de propostas FNS responderam HTTP 200 e seis planos foram vinculados oficialmente. O estado histórico `unauthorized` não se reproduziu nessas consultas; isso não certifica toda a descoberta municipal nem acesso futuro. Pagamentos agregados publicados na proposta permanecem separados de “Pago” pela emenda. A coleta mantém tentativas, falhas por alvo, evidência anterior e retentativas.
- Dos 45 números de propostas/planos do checklist, 35 foram reconciliados com vínculo oficial. Dez números convencionais foram localizados em Discricionárias e Legais, mas o endpoint consultado não confirmou a emenda nem sua parcela financeira: permanecem divergências a investigar. A diferença de identificadores internos versus públicos não foi tratada como ausência de treze propostas. Quatro aplicações diretas foram localizadas pela modalidade oficial.
- FNAS e FNDE permanecem sem contrato conectado. As 43 propostas de Parcerias da 012 não foram convertidas nos 34 repasses FNAS. A leitura das tabelas do HTML identificou 34 repasses nomeados e uma execução agregada sem beneficiário na tabela FNAS, além de cinco linhas explícitas sem proposta nas demais tabelas; a execução agregada não foi convertida artificialmente no sexto valor sem proposta. Cada linha possui classificação na reconciliação local.
- Evidências locais: `.local/emendas-acceptance/reconciliation.html`, `reconciliation.json`, `public-evidence.json` e `materialized-review.json`. Identidades sanitizadas não foram fundidas com CNPJs reais das consultas novas. Não houve escrita no Firebase nem alteração do snapshot original.
- Interface: seis indicadores com memória acessível no card; narrativa determinística; papéis e datas preservados; limites com âncora/foco; agrupamentos com rolagem interna; cache mantido ao reabrir e retornar. O mapa compartilhado foi exercitado com município selecionado, sem inferir localidade pelo nome do fundo.
- Validação focada: 77 testes aprovados em projeção financeira, Parcerias, leitura materializada, FNS, interface e mapa; após os últimos ajustes de apresentação, 52 testes de interface, hierarquia e programas aprovados. O roteiro de navegador do protótipo passou em paginação, cache, filtros, exercícios e 1440/390/320 px. A aceitação visual passou em 1440/1024/390 px e temas claro/escuro, incluindo ausência de overflow global, valores sem corte, explicação de indicadores e foco das limitações.
- Capturas produzidas e inspecionadas em `.local/emendas-acceptance/visual/gallery.html`: dashboard, card fechado, proposta expandida, múltiplas partes, aplicação direta, valor sem proposta, crítico, financeiro, indisponibilidade, mapa selecionado e versões móveis/temas. Situações fictícias estão identificadas como cenários de teste. O navegador utilizou transporte local interceptado; não certifica uma sessão autenticada do tenant nem uma implantação.
- Builds de frontend e Functions aprovados com Node 22.21.1; lint aprovado com avisos e build frontend com aviso de tamanho de chunks. A suíte geral executada teve 542 testes, 534 aprovados e oito falhas fora do escopo alterado: revisão de credenciais (uma), eleições gerais (uma comparação de timestamps com diferença de 1 ms), entrada/configuração local (uma) e configuração Firebase (cinco). Essas falhas não foram encobertas nem corrigidas por alteração de trabalho não relacionado.
- Sem commit, push ou deploy. A atualização do ambiente executando versões anteriores e a coleta autenticada completa não foram realizadas nesta entrega local.

### Complemento — investigação de integração FNAS

- Em 24/11, a exportação pública de microdados do painel FNAS gerou XLSX com 24.670 linhas de dados e colunas de programação, GND, ordem bancária, fundo, parlamentar e valor de repasse; sem coluna de número da emenda. O arquivo foi mantido somente em `.local/fnas-review/`, sem importação no Firebase.
- A publicação FNAS de 09/03/2026 apresentou 37 linhas históricas de pendências para Dr. Fernando Máximo/43600012, incluindo 21 números de programação e 16 linhas então não cadastradas. O cruzamento exato da programação, com parlamentar e GND conferidos, localizou 19 repasses no XLSX, somando R$ 1.500.000. Duas programações da publicação não apareceram na exportação; isso não prova falta de pagamento. A data da publicação não foi reutilizada como data de mudança da situação atual.
- `node scripts/reconcile-fnas-export.mjs <exportacao.xlsx>` produziu `.local/fnas-review/reconciliation.json` e `.rows.json`, com URLs, hashes SHA-256, chaves conciliadas e cobertura parcial. Essas linhas são preparação local para revisão, não conector ativado no monitor nem confirmação do total de 34 repasses do HTML. O indicador pago do Portal permanece separado.
- Complemento de apresentação: os 19 registros FNAS normalizados foram renderizados em cenário de navegador com expansão, fundo recebedor, programação e OB; a cobertura parcial aparece no card. A linha FNAS não entra em “Propostas vigentes” nem em “Pago”; teste de regressão de duas OBs para a mesma programação foi acrescentado. A URL XLSX observada em `/public/tempcontent/` foi gerada por sessão Qlik e não constitui endpoint agendável estável.

### Complemento — coleta FNAS sem navegador

- A chamada pública Qlik `OpenDoc` → `GetObject` → `ExportData` foi reproduzida pelo backend com sessão WebSocket e cookie da própria sessão. A exportação temporária retornou 24.670 linhas; o cruzamento com a publicação FNAS de 09/03/2026 produziu 19 repasses e R$ 1.500.000 para a emenda 202643600012, com duas programações publicadas sem linha correspondente no XLSX. O monitor agora executa essa coleta apenas para emendas 2026 com rota FNAS, marca cobertura `partial` e preserva linhas anteriores diante de falha ou lacuna da exportação. Nenhuma atualização foi feita no Firebase nesta validação local.
- `npm --prefix functions run build`, `npm run lint` e `npm run check:docs` passaram. Os 27 testes dirigidos de FNAS, roteamento setorial e projeção financeira passaram com Node 22. A suíte geral com Node 22 terminou em 543/550: uma falha em teste de credenciais/roster e seis em testes de configuração Firebase/local, sem relação com os arquivos FNAS alterados nesta etapa. A tentativa anterior com Node 20 falhou adicionalmente ao carregar `.ts`; o projeto exige Node 22.
- O detalhamento individual passou a carregar o FNAS já materializado do mesmo escopo, sem nova exportação Qlik na abertura do card. O dossiê deixou de rotular um snapshot parcial como “não conectado”. O seletor de snapshot rejeita outro tenant/ano/emenda, a fusão conserva repasses anteriores com aviso de cobertura e IDs de payloads do monitor são aceitos pela consulta auditável.
- Na simulação com o snapshot sanitizado de 24/11, a classificação orçamentária encaminhou 202643600006 e 202643600012 ao FNAS. A inclusão das 19 linhas conciliadas elevou de 163 para 182 os registros da emenda 012, enquanto o valor Pago do Portal permaneceu R$ 3.310.000 em ambos os retratos. Foram aprovados 29 testes dirigidos de backend e 39 testes de interface; builds de Functions e frontend de homologação com configuração sintética, lint, documentação e `git diff --check` passaram. O frontend oferece download do XLSX/PDF arquivado sem renderizar o base64 como texto.
- A checagem TypeScript global (`npx tsc --noEmit --incremental false`) ainda falha em `app/amendments-html-export.ts`, módulos WhatsApp e fixture de protótipo; não relatou erro nos arquivos FNAS alterados nesta etapa. Nenhum deploy ou escrita no Firebase remoto foi feito.
- A validação de ponta a ponta local passou em duas camadas: o monitor real com fonte FNAS simulada materializou o repasse e preservou a linha após falha; no emulador Firestore do projeto fictício `demo-campanha-bb`, a leitura retornou cobertura parcial, Pago do Portal isolado, histórico preservado em erro e payload bruto acessível apenas ao tenant autorizado. O teste foi integrado a `test:integration`. A suíte de integração completa ainda encerrou com 26 falhas em casos antigos de configuração de credenciais, modo de coleta e WhatsApp; o caso FNAS passou. A alteração do harness manteve os seis testes dirigidos de retomada e falha FNS/FNAS aprovados.

### Complemento — vínculo direto do painel público EstruturaSUAS em 24/11/2026

- O painel público de acompanhamento do EstruturaSUAS exportou 25.752 linhas, com recarga informada pelo Qlik em `2026-11-24T17:05:43.570Z`. Ao contrário da exportação isolada de repasses, suas colunas incluem emenda completa, programação, GND, ente, CNPJ, situação, OB e valores. A coleta local salvou o XLSX em `.local/fnas-review/estruturasuas-2026-public.xlsx`; nenhum dado foi enviado ao Firebase remoto.
- Para `202643600012`, a exportação publica 46 programações distintas, R$ 4.260.000 programados, R$ 3.910.000 empenhados e R$ 3.310.000 com OB. As 39 linhas com OB têm correspondência exata na exportação de repasses por programação, GND, UF, IBGE, município, autor, OB e valor. Sete programações estão sem OB no painel: uma em análise técnica, quatro empenhadas e duas em complementação/retificação. Essas sete linhas não foram classificadas como repasses nem como valores sem proposta.
- Nenhuma linha de `202643600006` apareceu nessa exportação; a cobertura parcial não permite concluir ausência de repasse ou proposta. A tabela do HTML reúne 34 fundos recebedores em linhas agregadas; as 39 OBs atuais correspondem exatamente aos mesmos 34 CNPJs e aos mesmos valores por CNPJ, totalizando R$ 3.310.000. Porto Velho aparece no HTML em uma linha de R$ 700.000 e na fonte atual em cinco OBs; Ji-Paraná aparece em uma linha de R$ 550.000 e em duas OBs. As demais 32 linhas têm uma OB cada. O cruzamento de 19 repasses pelo PDF histórico foi superado pela conciliação direta entre os dois painéis públicos. A lista de março continua evidência histórica, sem prevalecer sobre o painel de 24/11.
- A rotina de coleta do backend foi executada contra os dois painéis públicos em 24/11, sem escrita remota. Retornou 46 programações, 39 OBs conciliadas, sete programações sem OB e R$ 3.310.000 em repasses; a recarga EstruturaSUAS informada nessa execução foi `2026-11-24T17:35:44.532Z`. O build das Functions, o build Vite com identidade Firebase sintética de homologação, `check:docs`, `lint`, nove testes dirigidos de backend, 41 testes de interface e o caso FNAS no emulador Firestore passaram. O build Vite sem `VITE_FIREBASE_CONFIG` falhou como esperado na validação obrigatória da configuração. Nenhum commit, push ou deploy foi feito.
- Revisão visual posterior dos cards: a expansão ficou mais compacta, os cabeçalhos da tabela passaram a quebrar dentro de suas colunas, o estado crítico usa fundo discreto com marca lateral e texto legível nos temas claro e escuro, e o comando dos beneficiários não acrescenta uma linha vertical. Identificadores iguais de proposta/programação deixaram de ser repetidos na mesma célula. A captura com cenário fictício e a revisão do retrato materializado corrigido (`materialized-review.json`) com 46 linhas FNAS locais passaram em 1440, 1024 e 390 px, ambos os temas; 42 testes de interface e o build Vite com configuração sintética passaram. O teste visual usa dados locais e não certifica o estado do Firebase remoto.
- A exportação EstruturaSUAS publica CNPJ na mesma programação e OB que concilia o repasse. Após confirmar que os 39 registros com OB representam os 34 CNPJs e valores agrupados do HTML, o CNPJ passou a acompanhar a linha FNAS com o rótulo explícito da fonte; o nome do fundo permanece originário da exportação de repasses. A expansão local agora agrupa os 39 registros pagos em 34 fundos, mantendo as sete programações sem OB em grupos de papel distinto. O badge de sucesso dessas transferências diz “OB publicada”, sem atribuir novamente o valor ao indicador Pago da emenda.
- O usuário observou que o painel ainda mostrava FNAS como “Não conectado”. O retrato local de 24/11 confirmou `sourceCoverage.fnas=not_connected` e zero linhas FNAS, pois foi materializado antes do novo conector. A apresentação de 2026 passou a dizer “Sem coleta neste retrato”, inclusive nos limites e no dossiê; a consulta individual sem snapshot usa `never_checked`. Isso não altera o estado gravado nem disponibiliza os dados no Firebase remoto. A captura local reproduziu o estado histórico e mostrou a mensagem revisada; a integração exige publicação do código e nova atualização das fontes para materializar os 46 registros.

### Complemento — conciliação de indicação SIOP e Parcerias

- A projeção passou a usar as indicações do SIOP como posição vigente e a tratar valores de Parcerias como evidência de vínculo, sem adicioná-los à soma. Beneficiário ou valor de Parcerias sem correspondência segura causa conflito e bloqueia “Sem indicação”, “Excesso indicado” e “Indicado ainda não empenhado”; sem SIOP, o valor de Parcerias permanece parcial. A explicação aparece em “Limites da consulta”.
- No retrato local de 24/11, o antigo excesso de R$ 5.185.000 da emenda 202643600012 deixou de ser confirmado. A emenda 202643600006 continua com R$ 430.000 de indicações do SIOP e nenhum registro adicional de Parcerias; os R$ 200.000 do HTML histórico não foram incorporados sem evidência oficial. As emendas 007, 008, 009 e 013 também passam a indicar conflito onde Parcerias publica beneficiários ou valores não conciliados. A leitura materializada recalcula a projeção a partir das linhas preservadas; nenhuma escrita remota foi feita nesta validação.
- Passaram 19 testes dirigidos da projeção, 48 testes de interface, builds de Functions e Vite, lint dos arquivos alterados, `check:docs` e `git diff --check`. O HTML local de revisão das emendas 009 e 012 conservou as contagens de propostas, fundos e OBs após a mudança de cálculo.

### Complemento — confronto dos 12 cards com o relatório e conciliação oficial em 24/11/2026

- O `siconv_emenda.csv` oficial do Transferegov contém, para a 006, uma indicação de R$ 200.000 ao CNPJ 15.862.741/0001-59 no programa 5500020260005, sem ID de proposta. A coleta local de Discricionárias inclui esse registro. Com status `ok` da fonte, a projeção combina esse beneficiário distinto com R$ 430.000 do SIOP, chega a R$ 630.000 indicados e calcula R$ 200.000 acima da dotação. A chamada do card passa a mostrar “3 propostas vigentes e 1 valor sem proposta”; a tabela mostra o CNPJ e declara que o número oficial não foi publicado. A linha da 004 com mesmo CNPJ e valor SIOP é excluída da soma duplicada.
- Na 012, 46 programações FNAS somam R$ 4.260.000 e coincidem por CNPJ e valor com as indicações SIOP, inclusive as duas parcelas legítimas de R$ 200.000 em classificações diferentes. Com FNAS `partial`, o card exibe o valor SIOP conhecido e os vínculos de Parcerias divergentes, enquanto os saldos derivados permanecem parciais. Os 34 fundos pagos, 39 OBs e sete programações sem OB mantêm identidades e contagens separadas.
- A conferência dos 12 cards contra o HTML de 13/11 e o retrato local de 24/11 registrou: 002–003 preservam proposta/aplicação direta, mas a situação atual inclui impedimento ou análise; 004 tem três propostas na coleta atual contra ausência no HTML antigo; 005 mantém proposta e aplicação direta com ação 2E87; 006 incorpora a indicação oficial sem proposta; 007–008 mantêm contagens de propostas, mas as situações de atraso do HTML não são afirmadas com FNS parcial; 009 mantém cinco propostas e aplicação direta, com três aguardando formalização no retrato atual; 010 mantém seis planos de ação, complementação e impedimento; 011 mantém uma proposta em análise com ação 20ZG; 012 distingue fundos, OBs e programações; 013 tem três propostas no retrato local atual, mas a cobertura FNS parcial impede afirmar paridade com as duas do HTML. Os badges refletem a situação publicada no retrato, não a data histórica do HTML.
- A página local `http://127.0.0.1:5175/emendas` foi observada autenticada no tenant Fernando Máximo após reconstrução das Functions: 12 emendas, Discricionárias `ok` com 16 registros, FNAS `partial`, FNS `partial`; o radar mostra R$ 200 mil confirmados acima da dotação com cobertura de 7/12 emendas. O card 006 expandido foi conferido em viewport desktop e 390 px; a tabela fica rolável horizontalmente no celular. Isso valida a homologação local, sem deploy. Os limites das fontes parciais seguem apontados no fim da página.

### Complemento — mapa, descrições, linha do tempo e alertas em 24/11/2026

- O mapa deduplica grafias equivalentes de municípios e deixou de atribuir a dotação integral da emenda a cada localidade. A lista territorial agora mostra contagem de emendas e identifica que o valor municipal não foi atribuído; os indicadores financeiros da seleção continuam identificados como pertencentes às emendas completas.
- Na 006, a indicação oficial de R$ 200 mil continua sem número de proposta publicado. O nome do beneficiário foi recuperado apenas do retrato histórico de impedimentos para o mesmo CNPJ e emenda, com essa origem temporal explicitada na tabela; nenhum número foi inventado.
- O card mostra o nome de programa publicado, objeto da proposta quando disponível e abre as descrições sob demanda. A linha do tempo usa somente eventos com datas verificáveis, separa emenda, proposta, plano e programação, e não converte a posição do impedimento histórico em evento atual. O modal respeita `prefers-reduced-motion`.
- A rota de alertas foi restaurada no painel. O assunto apresenta a situação pública e o vínculo com proposta, plano ou programação, sem promover IDs internos a números oficiais. O link abre a emenda no exercício e tipo corretos; a leitura foi conferida em uma emenda coletiva RP7 de 2024. A consulta de alertas usa índice composto quando disponível e possui fallback restrito ao tenant para o ambiente HML sem esse índice, com custo de leitura maior até sua publicação.
- A página autenticada foi conferida em desktop e em 390 × 844 px: sem estouro horizontal global; a tabela de propostas rola dentro do card. O build Firebase/Vite passou, assim como 49 testes de interface, os testes dirigidos de mapa, eventos, alertas e cobertura FNS, a retomada da coleta FNS, lint, documentação e `git diff --check`. Não houve commit, push ou deploy nesta etapa.
- Após reconstruir a imagem local das Functions, a coleta HML FNS retomou as emendas 007, 008, 009 e 013 até não restarem alvos adiados: o painel mostrou quatro emendas consultadas e 31 propostas vinculadas. O status da fonte continua `partial` pela limitação declarada do portal público FAF, sem alegar cobertura integral de repasses ou pagamentos. O teste de retomada passou em 3/3 casos, inclusive atualização forçada que preserva alvos já concluídos. A interface da 013 passou a atribuir o aviso de adiamento somente à emenda afetada durante a coleta, sem repetir o número global de pendências no card.


### Complemento — deploy parcial das Functions HML em 25/11/2026

- A compilação `npm --prefix functions run build` passou. Após a ativação da Secret Manager API no projeto `campanha-ulissis-lima-hml`, a tentativa de deploy deixou de falhar na API e revelou a ausência do segredo `BB_WEBHOOK_EDGE_KEY`. Nenhum segredo substituto foi criado.
- A publicação direcionada de `mandatePublicData` e `manageAmendments` usou pacote temporário com somente esses exports e o projeto HML explícito, preservando os arquivos versionados e as demais Functions. O Firebase informou atualização bem-sucedida de `mandatePublicData` e falha ao configurar a política de invocação do serviço Cloud Run `manageamendments`.
- `firebase functions:list` passou a listar ambas. Uma requisição GET sem payload retornou HTTP 400 em `mandatePublicData` (a Callable foi alcançada) e HTTP 403 em `manageAmendments` (invocação bloqueada). Não houve teste autenticado dos dados do tenant. A Function `createPerson` não foi publicada. O deploy de Functions permanece incompleto; a permissão de invocação de `manageAmendments` exige correção por administrador do projeto, sem alterar políticas de forma improvisada.


### Complemento — conclusão da invocação de Emendas HML em 25/11/2026

- Leitura somente de configuração confirmou `invokerIamDisabled=true` no Cloud Run `mandatepublicdata` e ausência da opção em `manageamendments`; ambos os serviços tinham bindings IAM vazios. O código da Callable de Emendas permanece com `invoker: 'private'`, e seu handler exige Firebase Auth, administrador ativo, tenant autorizado e cliente ativo.
- Após validação `validateOnly` da alteração restrita ao serviço `manageamendments`, a checagem IAM de invocação foi desativada somente nele, sem alterar política da organização nem criar binding `allUsers`. A operação Cloud Run terminou sem erro. O deploy direcionado de `manageAmendments` foi repetido e concluído com sucesso; a revisão pronta passou a `manageamendments-00003-gaw`, mantendo `invokerIamDisabled=true`.
- Uma POST sem autenticação com `action=state` retornou HTTP 401 e `UNAUTHENTICATED` pelo handler, em vez do 403 anterior do Cloud Run. Isso valida o caminho de invocação e a barreira de autenticação; não valida uma consulta autenticada de tenant. O pacote de deploy temporário foi removido e alterações locais anteriores foram preservadas. A publicação geral das Functions e `createPerson` não fizeram parte desta conclusão.


### Complemento — restauração das fontes no Hosting HML em 25/11/2026

- `functions:list` mostrou `manageAmendments` e `mandatePublicData`, mas não `createPerson` nem `pollAmendments`. O frontend de Emendas ainda enviava suas ações por `createPerson`; isso impedia a leitura do painel apesar de `manageAmendments` já estar publicada. O transporte do dashboard, propostas, documentos, votos, evidências e catálogo de autores foi direcionado à Callable dedicada, mantendo `action`, `tenantId` e o contrato de autorização do handler. O cruzamento suplementar de cargo no seletor de autores ainda depende de `createPerson` e é não bloqueante.
- `npm run check:deploy` passou com a configuração pública HML fornecida ao processo de build. `npm run lint` passou com avisos preexistentes. O Hosting foi publicado com sucesso em `campanha-ulissis-lima-hml` e `gerenciador-campanha-hml`; ambos serviram o novo bundle `assets/painel-BgCicxN0.js`. A publicação de Hosting avisou que o rewrite `syncCompletedContractToFinance` não tem endpoint HML, sem impedir a publicação.
- `pollAmendments` foi publicada com sucesso como Function agendada a cada 60 minutos. A leitura somente dos estados do monitor `fernando-maximo-mandato` confirmou `publicMonitoring=true`; em 2026, SIOP, Parcerias, Transferegov, Transparência, Coletivas e Discricionárias estavam `ok`, FNS e FNAS `partial`, FNDE `not_connected`. As fontes principais foram consultadas em 25/11 por volta de 21h30 UTC. Isso comprova registros materializados, não uma coleta nova produzida pelo agendamento recém-publicado. Não houve consulta autenticada pelo navegador nem confirmação de que cada indicador renderizou corretamente após o deploy.
- Os pacotes de deploy temporários foram removidos. Nenhum commit ou push foi feito; alterações locais anteriores permaneceram intactas.
