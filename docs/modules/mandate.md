# Módulo Mandato

> A apresentação territorial Stitch e seu shell citados abaixo ainda não estão versionados nesta revisão. As descrições dessa prévia não atestam disponibilidade na branch.

## Objetivo

Oferecer visão de resultado eleitoral, território, agenda, propostas, atividade parlamentar, comunicação pública e reembolsos usando a identidade oficial do cliente.

## Identidade e acesso

O backend resolve candidato ou parlamentar a partir do tenant autenticado. Nome, UF, cargo ou identificador enviados pelo navegador são filtros auxiliares e não podem substituir essa identidade.

## Interface — camada legada Soft Premium

O [design system vigente](../../DESIGN.md) usa o Console como referência para telas novas e refatoradas. O [plano por rota](../specs/mandato-prime-stitch-migration.md#refatoração-do-painel-legado-para-o-console) descreve a adoção progressiva. Esta seção registra os estilos e comportamentos das telas que ainda dependem do Soft Premium.

Os fundamentos visuais de Mandato ficam em `app/mandate-soft-premium.css`, importado por `app/globals.css`. A aplicação depende de `html[data-system-mode="mandate"]`, inclusive para componentes Base UI renderizados em portais. Campanha e páginas públicas não ativam essa camada.

Os fundamentos centralizam a paleta clara/escura, superfícies, bordas, raios de 10/14/18 px, espaçamento, sombras e tempos de movimento. Botões recebem variantes identificáveis por `data-variant`; campos, checkbox, badges, skeletons, cards e superfícies flutuantes consomem a camada de Mandato, inclusive em portais. A consulta e o dashboard de Emendas recebem aliases para seus tokens legados. Os controles mantêm seus tamanhos e contratos atuais. Plus Jakarta Sans nos títulos, Inter na interface e Source Code Pro nos identificadores e trechos técnicos são servidas localmente, com licenças OFL e origens em `public/fonts/mandate-soft-premium/SOURCES.md`. Manrope permanece como fallback. Títulos e texto corrido de Campanha e das páginas públicas mantêm a tipografia existente; os controles de formulário passam a usar Inter na camada compartilhada.

Os controles de formulário do projeto usam a camada Soft Premium compartilhada de `app/globals.css`: inputs, seletores, datas, áreas de texto, seleção, anexos e estados de foco, erro e desabilitado. Seletores nativos recebem seta e altura consistentes nos temas claro e escuro, enquanto o menu de opções permanece nativo do navegador. Ela alcança controles compartilhados e elementos nativos sem alterar seus valores, validações ou submissões; campos internos de combobox, uploads ocultos e controles especiais preservam sua estrutura. `MoneyInput` acrescenta prefixo R$ e sufixo BRL nos dois modos do produto, mantendo o valor e a validação originais do campo. O cadastro de despesas e previsões apresenta esses adornos nos valores; a soma inválida das fases é associada aos dois campos para leitura assistiva. Em notas e reembolsos, o valor usa o mesmo padrão e o anexo recebe área de seleção com nome do arquivo e foco visível. A configuração bancária usa essa área para o certificado, sem alterar limite, leitura ou envio. Pesquisa legislativa exibe busca com ícone; anotações do acompanhamento exibem indicação de registro manual e contagem de caracteres, preservando a separação dos dados oficiais. Os exemplos de cota e envio de dossiê do catálogo não criam novas regras ou operações no produto.

A interface permanece em português. Azul identifica ações e empenhos; o indicador de total pago usa verde, sempre acompanhado da etapa textual e da evidência existente. Liquidado e pago continuam distintos. O texto de formalização no tema claro usa marrom sobre amarelo suave para legibilidade. A biblioteca visual não cria novas ações de pagamento, previsões ou recursos de IA.

A migração segue por catálogo dos componentes, consolidação dos filtros/cards/estados da consulta de Emendas e expansão às demais áreas. Estilos específicos ainda não migrados permanecem nos arquivos das respectivas telas. A verificação visual deve cobrir ambos os temas, portais, teclado, movimento reduzido e mobile; `tests/mandate-soft-premium.browser.mjs` verifica os componentes básicos e a restauração do tema Campanha após troca de modo.

Na consulta de beneficiários, filtros, cards e painéis seguem os mesmos tokens. A cor verde identifica somente os indicadores de valor pago atribuído e recebido em conta; os demais indicadores usam azul, inclusive quando a cobertura é confirmada. Os nomes, a cobertura e as notas de cada indicador permanecem visíveis para não sugerir equivalência entre etapas financeiras. Cada controle de explicação é nomeado pela sua etapa para navegação assistiva.
O resumo identifica também o exercício quando a consulta cobre um único ano. Se a lista de exercícios autorizados falhar, o formulário bloqueia a consulta e oferece nova tentativa, sem apresentar a falha como ausência de exercícios. O link com CNPJ e exercício mantém a busca automática após recarregar a página, inclusive com os efeitos de desenvolvimento executados duas vezes.

Em Atividade legislativa e Propostas, controles nativos legados usam as classes `mandate-control` e `mandate-action`. Elas seguem cores, foco e estados dos componentes compartilhados sem alterar a semântica de seleção nem as consultas. Avisos de fonte usam o mesmo tom de alerta nos dois temas.

Agenda ainda usa essas classes nos filtros e seletores, além de `mandate-surface` nos cards. Em `/mapa-territorial`, a apresentação usa controles e tokens Stitch em [mandate-territory.tsx](../../app/mandate-territory.tsx) e `mandate-territory.css`, preservando mapa, recortes, representantes e consultas públicas. A seleção de território e cargo continua expressa por `aria-pressed`; avisos de fontes públicas não são convertidos em estados vazios. A projeção C02 v2 abre o Mapa no `territory-operational-shell.tsx` somente com o grant `politica.territorio.read` e o destino `political.territory`, conforme o [contrato C02](../specs/mandato-prime-governance-contract.md#projeção-do-painel-superior). Nesse fluxo autenticado, a consulta de eleitos atuais usa a Callable `mandatePublicData`; o histórico TSE e as malhas IBGE mantêm suas fontes e estados de falha. Os gates e a ativação da política permanecem independentes. O mesmo componente aparece em `/political/mapa` no [shell Stitch TEST](../specs/mandato-prime-political-stitch-progress.md#mapa-territorial-no-stitch-test--8-de-dezembro-de-2026), com representantes atuais demonstrativos identificados como simulação; `/political/territorio` continua sendo o Resumo factual C09.

Na Agenda, o calendário mantém sete colunas em telas estreitas, nomeia cada dia por extenso para leitores de tela e distingue singular e plural nas contagens. A nova consulta pública limpa o escopo anterior antes de carregar; falha de fonte não conserva um escopo de resposta antiga.

Eventos oficiais cujo título vier vazio da fonte exibem “Título não informado pela fonte”, preservando data, situação e link quando fornecidos. Quando o campo de título inclui uma descrição extensa ou marcação HTML, o card usa a primeira linha legível como cabeçalho e oferece o texto completo, sem executar a marcação, em um painel expansível.

Em telas estreitas, os cards de eventos oficiais empilham data e detalhes e quebram textos longos da fonte para evitar rolagem lateral da página.

Notícias na web e Alertas de Comunicação usam as mesmas superfícies e ações. As datas de Notícias preservam a exceção vigente: fundo branco e texto preto nos dois temas. Cobertura, cache, leitura individual e falhas de fonte continuam descritos em texto; a camada visual não altera as consultas, a marcação de leitura nem as preferências de entrega.

Na central de Alertas, a origem selecionada acompanha o parâmetro `origem` da URL para permitir atualização e navegação pelo histórico do navegador. Trocar de origem remove o parâmetro `alerta`, que identifica um item específico da origem anterior.
O cabeçalho da origem ativa repete sua contagem de não lidos quando ela foi carregada; contagem indisponível não é apresentada como zero.

Em `/meu-resultado`, o conteúdo personalizado do Mandato usa os tokens e superfícies Stitch nos temas claro e escuro. O cabeçalho e os painéis apresentam vínculo, turno, votos, custos, distribuição territorial e link oficial do TSE com os dados existentes. A consulta geral e o modo Campanha continuam usando suas superfícies anteriores. A rota permanece no fluxo de autorização legado; sua posição e seus grants no C02 ainda dependem de definição, conforme o [plano de migração](../specs/mandato-prime-stitch-migration.md#sequência-de-execução).
O painel de desempenho do Instagram usa a mesma superfície Stitch nessa rota. A conversa de IA sobre o candidato e os estados de erro ou período anterior das métricas seguem as regras do [Módulo Estratégia e Analytics](strategy.md).

Em Configurações, os cartões de acesso e segurança, o painel bancário e o assistente de WhatsApp usam as superfícies do Mandato. Seletores e caixas nativos adotam foco e cores dos controles compartilhados; os fluxos de credenciais e permissões seguem os módulos [Financeiro](finance.md) e [Comunicação](communications.md).

Os cartões de indicadores e território e os estados de carregamento e ausência de vínculo usam as superfícies da mesma camada. Erros são anunciados como alerta e o carregamento recebe nome acessível; lacunas de distribuição por RA ou município continuam explícitas, sem inferir ausência de votos.

Na consulta geral, os totais de brancos e nulos, a tabela de candidatos e o acesso à distribuição por RA seguem a mesma camada. A busca e a tabela têm nomes acessíveis; cada botão de candidato expõe a seleção, recebe foco visível e a busca sem correspondências informa o resultado vazio.

Em Notas e reembolsos, painéis, filtro de situação e caixa de quitação informada usam os tokens do Mandato. Os avisos de integração indisponível e de consulta limitada recebem o tom de advertência; aprovação interna, envio ao Cotas Net e quitação informada continuam estados distintos.

As notas internas exibem a situação em um selo textual; a aprovação interna usa azul, sem sugerir pagamento ou protocolo externo. Registros públicos da Câmara e estados vazios usam superfícies neutras, mantendo a fonte e a ressalva de que débito na cota não confirma crédito bancário.

No Financeiro compartilhado, a camada de Mandato estiliza as abas, os filtros de período, os cartões da lista de despesas e o aviso de possíveis duplicidades. As abas expõem a seleção por `aria-pressed`, e a busca e o filtro de situação recebem nomes acessíveis. A camada não altera os estados de pagamento, os limites, os totais nem a aparência do modo Campanha.

A aba Previsão de custos oferece cadastro direto na seção de previsões; o fluxo e a diferença para a simulação estão descritos no [Módulo Financeiro](finance.md).

O card de Previsões cadastradas e suas seções internas usam superfície neutra: branca no tema claro e escura no tema escuro. Os títulos e selos continuam diferenciando previsão da campanha e previsão fora da campanha sem tingir os fundos.

Em Pagamentos, aviso de ambiente, filtros nativos, tabela de despesas elegíveis e histórico usam os tokens de Mandato. A seleção da tabela e o filtro entre lotes em acompanhamento e pagos ficam visíveis e acessíveis; o estado bancário e as condições de confirmação permanecem definidos no [Módulo Financeiro](finance.md).

A tabela de despesas conserva a largura das colunas em telas estreitas e pode receber foco para rolagem horizontal pelo teclado. O filtro sem resultados apresenta a mensagem dentro da tabela, mantendo o contexto dos cabeçalhos.

Na revisão do lote, cada lançamento aparece como item separado, com favorecido e valor legíveis antes da confirmação; a apresentação não altera o envio nem a liberação bancária.

O teste avulso mantém o card neutro e a área interna transparente; as linhas de beneficiário seguem a borda do tema e o resumo expansível oferece foco visível.

No histórico, lotes e lançamentos recebem superfícies neutras, estados vazios são anunciados e o resumo que abre os detalhes tem foco de teclado visível. Ocorrências e falhas mantêm seus textos e avisos; nenhum estado intermediário recebe aparência de pagamento concluído.

Os diálogos de ocorrências e conferência usam grupos neutros, tabela com rolagem horizontal em telas estreitas e foco visível nos resumos expansíveis. As ressalvas e os resultados individuais retornados pelo BB permanecem explícitos.

O diálogo de situação e comprovante apresenta o texto retornado pelo banco em uma área legível e com rolagem, preservando quebras de linha e identificadores longos.

Na visão geral de Estratégias, perfil, análise da IA, indicadores e lista usam as superfícies de Mandato. Valores ausentes permanecem distintos de zero, conforme o [Módulo Estratégia e Analytics](strategy.md).

Na edição de Estratégias, painéis, cartões de posts e estados vazios seguem as mesmas superfícies. Cartões acionáveis oferecem foco visível, e os posts selecionados mantêm destaque e `aria-pressed`.

## Áreas

### Resultado e território

Históricos eleitorais usam snapshots públicos do TSE por ano e território. Eles representam resultado eleitoral, não ocupação efetiva do cargo em qualquer data. Suplências, cassações, substituições e eleições suplementares podem não estar cobertas.

Na rota legada `/resultados-2026`, a apresentação Stitch reutiliza `ElectionResultsView` com `/meu-resultado`: seleção de cargo, UF, município, turno, partido e candidato conserva o adaptador TSE e o detalhe territorial. A distribuição por RA usa o cruzamento materializado de locais de votação; para outros estados, falhas de consultas municipais são indicadas como cobertura parcial, sem converter municípios indisponíveis em zero. A posição dessa rota no catálogo C02 v2 permanece dependente da decisão de destino e autorização registrada no [plano de migração](../specs/mandato-prime-stitch-migration.md#refatoração-do-painel-legado-para-o-console).

O shell Stitch TEST oferece `/political/eleicoes` como prévia sintética do mesmo componente, com marcador explícito de simulação e fonte TSE substituída apenas no grafo de prévia. Essa rota não altera a autorização operacional de `/resultados-2026` nem cria destino C02. O exemplo abre no DF e oferece o botão de votos por RA; o diálogo usa somente regiões e totais sintéticos, sem consultar o arquivo oficial.

### Agenda

Agenda privada usa eventos do cliente. Agendas públicas consultam Câmara e Senado. A existência de evento público não confirma presença do parlamentar.

### Propostas

Planos vêm de arquivos oficiais do TSE e são validados por eleição, cargo, território e candidato. Plano de governo não deve ser inventado para cargo sem essa modalidade. PDF pode continuar disponível mesmo quando extração de texto falhar.

### Comunicação e atividade parlamentar

As abas `Comunicação oficial` e `Notícias na web` ficam no topo, com botões pill: o selecionado tem fundo branco e texto preto; o inativo usa fundo transparente, texto do tema e borda. A seleção preserva `aria-pressed` e foco de teclado visível. Ambas seguem a mesma hierarquia: eyebrow `Voz do mandato`, título grande e descrição com nome em negrito fora do painel arredondado de consulta. Datas têm fundo branco e texto preto nos dois temas; painel e botão de busca usam os tokens existentes. Na web, somente as datas e a busca ficam junto à ajuda no painel; estados, metadados de cache e lista ficam abaixo, sem filtros oficiais ou localidade.

Na Comunicação, o frontend envia `sourceFilter` em cada etapa da consulta, inclusive na continuidade por `offset`/`snapshot`. O backend consulta somente a opção selecionada: `Câmara` inclui discursos do serviço de sessões (SOAP), eventos/notas e discursos próprios da API; `Senado` inclui plenário e comissões; `STF` inclui somente notícias institucionais. `Todas as fontes` ou campo omitido mantém a consulta conjunta existente. O filtro não altera a identidade parlamentar resolvida pelo tenant. Regressões: `functions/test/mandate-communication.test.cjs`.

Cobertura pode ser parcial por paginação, transcrição ainda indisponível ou bloqueio da fonte. Falha de uma publicação não significa ausência de fala ou menção.

#### Notícias na web — cache e cooldown (passos 1 a 4)

Modo separado na Comunicação, fora de `Todas as fontes` e de `sourceFilter`. O formulário usa o parlamentar cadastrado e período de até 32 dias inclusivos, sem localidade ou nome editável. A action `webNews` da callable `mandatePublicData` resolve a identidade no tenant autorizado; não aceita a identidade livre enviada pelo navegador. As permissões estão no [Modelo de segurança](../security-model.md).

O backend retorna metadados estruturados do Google News RSS (título em texto, data de publicação, link RSS e veículo), período, consulta e instante de coleta. A UI preserva carregamento, erro, vazio e instante de consulta e lista **somente título, data de publicação e link obrigatório para a matéria**. Não exibe veículo, resumo ou corpo. Títulos são renderizados como texto pelo React; datas usam `pt-BR` e UTC explícito para não deslocar o dia, inclusive quando recebidas somente como data. Links intermediários do Google News RSS são aceitos e abrem em nova aba com `rel="noopener noreferrer"`, sem visita ou decodificação automática do artigo.

O título é o link de abertura, com ícone externo após o texto; não há ação separada `Abrir matéria`. Um botão de ícone independente, com nome acessível contextual, tooltip e foco visível, copia somente o endereço retornado pelo RSS para compartilhar, inclusive quando intermediário do Google. A cópia não busca nem resolve o destino e não inclui texto da notícia. A confirmação por item e o ícone de sucesso aparecem somente após a resolução de `navigator.clipboard.writeText`; indisponibilidade ou rejeição explicam a falha e orientam copiar o endereço pelo título. Nova busca, mudança de datas, tenant/parlamentar ou desmontagem invalidam confirmações pendentes; uma nova tentativa substitui o feedback anterior. Regressões de links, ícones, clipboard e reset: `functions/test/mandate-web-news.test.cjs`.

A lista e seu resultado são tipados. Como defesa adicional, a UI descarta registros sem título não vazio, data válida ou link HTTPS no formato esperado do RSS, sem credenciais ou porta alternativa. A contagem exibida corresponde às linhas válidas; se nenhum registro recebido for utilizável, o estado informa isso sem alegar RSS vazio. Trocar tenant/parlamentar ou editar datas limpa o resultado; respostas tardias após troca ou desmontagem são ignoradas.

A mesma pesquisa autorizada reutiliza o cache Firestore por **30 minutos a partir do sucesso**, inclusive quando o RSS válido retorna zero itens. A identidade oficial persistida (nome normalizado, `id` e `source`), tenant, período e versão delimitam a pesquisa; mudar o período permite outra consulta, sem bloqueio global. `force`, identidade livre, localidade e filtros do navegador não contornam o cache. A UI mostra `checkedAt` (última atualização), `nextRefreshAt` (próxima consulta externa disponível) e `fromCache`. O botão permite carregar o cache após reload; não há polling, busca automática ou renovação externa durante a janela.

O backend adquire lease transacional de 60 segundos, superior ao timeout de 18 segundos do fetch. Consulta concorrente da mesma pesquisa recebe erro `aborted`, com `details.reason=web-news-in-progress`, `retryable=true` e `retryAt`, nunca sucesso vazio. Fetch ocorre fora da transação. Lease expirado permite retomada; token de propriedade e prazo são conferidos antes de publicar, impedindo que um proprietário antigo sobrescreva o resultado novo. Falhas liberam somente o lease ainda pertencente à chamada e não criam cooldown de 30 minutos. Se a liberação falhar por indisponibilidade do Firestore, o lease expira normalmente.

Erro de fonte, formato, tamanho ou persistência não substitui o último sucesso nem prolonga seu frescor. O backend não entrega cache expirado como sucesso; a UI mantém a lista já carregada em caso de erro da mesma pesquisa, com aviso de resultado anterior possivelmente desatualizado. O esquema e a retenção estão no [Modelo de domínio](../domain-model.md#cache-de-notícias-na-web). Não há novas fontes nem armazenamento de RSS bruto ou artigos.

Não se lê conteúdo de artigos nem se resolvem links externos. Os resultados podem incluir homônimos, são limitados pelo feed e não confirmam menção no corpo do artigo. Vazio significa apenas nenhum item retornado no recorte, não ausência de notícias. Falhas HTTP/rede e RSS inválido geram erro, nunca sucesso vazio. Contrato e limites da fonte: [Integrações](../integrations.md#google-news-rss--notícias-na-web).

Implementação: `app/mandate-web-news.tsx`, navegação em `app/mandate-content.tsx`, autorização em `functions/src/mandate-public.ts`, integração isolada em `functions/src/mandate-web-news.ts` e cache em `functions/src/mandate-web-news-cache.ts`. Regressões de RSS/HTTP, identidade, autorização, listagem HTML/escape, datas UTC, links seguros, indicadores de cache, preservação da lista em erro e respostas tardias entre tenants: `functions/test/mandate-web-news.test.cjs`. Relógio falso, vazio cacheado, fronteira de expiração, isolamento, concorrência, retomada/fencing e liberação após falha: `functions/test/mandate-web-news-cache.test.cjs`.

### Retratos e representantes

Fotos e catálogos usam identificadores oficiais. Ausência ou falha técnica deve ser exibida sem substituir a imagem por outra pessoa.

## Fontes e arquivos

- Frontend: `app/mandate-*.tsx`, `app/election-results-view.tsx`.
- Backend: `functions/src/mandate-public.ts`, `mandate-content.ts`, `mandate-communication.ts`, `tse-proposal-archive.ts`.
- Histórico: `lib/mandate-history.ts`, `public/data/mandate-history/`.
- Detalhes de fontes: [mandato-fontes-publicas.md](../mandato-fontes-publicas.md).
- Detalhes visuais e históricos: [mandato-layout.md](../mandato-layout.md).

## Regras de segurança e qualidade

- exigir autenticação e vínculo válido com tenant;
- não usar identidade parlamentar livre enviada pelo cliente;
- não incluir dados pessoais desnecessários em catálogos públicos;
- indicar fonte, período, paginação e falhas;
- não interpretar resultado eleitoral como exercício do cargo;
- não transformar ausência de transcrição em ausência de participação.

O [C09](../specs/mandato-prime-briefs-contract.md) fornece resumos factuais de múltiplos exercícios, perguntas de conferência e relatórios privados TXT/JSON/PDF. Reutiliza cálculos C05, cache exato C06 e contagens internas de eventos, com referências e autorização revalidada. O corpo factual é determinístico; o Coach separado pode priorizar perguntas com a IA existente, sem declaração automática de entrega física; fontes adicionais, ativação e frontend permanecem pendentes.

A exportação C09 também possui fila local com retomada, cancelamento e download privado, para relatórios salvos. O worker não coleta novas fontes ou amplia o recorte; estados e limites estão no [C09](../specs/mandato-prime-briefs-contract.md#exportações-assíncronas).
