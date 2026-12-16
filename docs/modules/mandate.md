# Módulo Mandato

## Objetivo

Oferecer visão de resultado eleitoral, território, agenda, propostas, atividade parlamentar, comunicação pública e reembolsos usando a identidade oficial do cliente.

## Identidade e acesso

O backend resolve candidato ou parlamentar a partir do tenant autenticado. Nome, UF, cargo ou identificador enviados pelo navegador são filtros auxiliares e não podem substituir essa identidade.

## Integração da interface

Consulte o [guia do Next.js](../specs/stitch-mapa-de-rotas.md) para rotas, fontes e permissões. Em Território, a projeção C02 v2 exige `politica.territorio.read` e o destino `political.territory`. A consulta de eleitos atuais usa `mandatePublicData`. O acervo histórico TSE e as malhas IBGE preservam recortes e estados de cobertura.

Em `/mapa-territorial`, o Next.js reutiliza o mapa SVG do Mandato legado: Brasil → UF → município ou RA, seleção por mapa e lista, zoom e filtro por cargo. A rota sai do bloqueio de integração, mas só abre para quem recebeu o destino C02; os perfis existentes não ganham o grant automaticamente. `mandatePublicData` revalida `politica.territorio.read` antes e depois das ações `politicians` e `photo` para contas C02 v2, preservando o fluxo legado v1. O panorama atual usa `period:current`; 2026 explícito consulta o TSE e os demais anos leem snapshots históricos públicos sob demanda. Link para Propostas aparece somente quando esse destino também está autorizado. Ausência ou falha de fonte e resultado eleitoral não confirmam exercício atual.

Selecionar um município ou RA destaca o contorno sem deslocar o mapa. Aproximar território e Ver mapa completo usam a transição do legado, com mudança imediata quando a preferência por movimento reduzido está ativa. Os rótulos seguem o espaço disponível dentro dos contornos. A seleção preserva o período explícito. Para uma eleição geral consultada em um município, o painel orienta voltar à UF ou escolher uma eleição municipal.

As consultas de representantes usam cache em memória com TanStack Query, separado por sessão, gabinete, revisão de autorização e recorte. Ao revisitar um recorte, dados anteriores aparecem enquanto uma nova consulta é feita; falha de atualização é indicada. Recusa de autorização oculta os dados e revoga a sessão. Troca de identidade, gabinete ou revisão recria o cache. A malha geográfica e as demais telas ainda não usam esse cache.

Consulta de Beneficiários usa exercício autorizado e CNPJ. Distinga valor pago atribuído, valor recebido em conta, dado parcial e consulta indisponível. Preserve os parâmetros de CNPJ e exercício em recargas e links diretos.

Em Alertas, o parâmetro `origem` seleciona a fonte e `alerta` identifica o item. Ao trocar de fonte, descarte o identificador do item anterior. A contagem de não lidos depende da leitura confirmada.

## Áreas

### Resultado e território

Históricos eleitorais usam snapshots públicos do TSE por ano e território. Eles representam resultado eleitoral, não ocupação efetiva do cargo em qualquer data. Suplências, cassações, substituições e eleições suplementares podem não estar cobertas.

Na rota legada `/resultados-2026`, a apresentação Stitch reutiliza `ElectionResultsView` com `/meu-resultado`: seleção de cargo, UF, município, turno, partido e candidato conserva o adaptador TSE e o detalhe territorial. A distribuição por RA usa o cruzamento materializado de locais de votação; para outros estados, falhas de consultas municipais são indicadas como cobertura parcial, sem converter municípios indisponíveis em zero. A posição dessa rota no catálogo C02 v2 permanece dependente da decisão de destino e autorização registrada no plano de migração.

O shell Stitch TEST oferece `/political/eleicoes` como prévia sintética do mesmo componente, com marcador explícito de simulação e fonte TSE substituída apenas no grafo de prévia. Essa rota não altera a autorização operacional de `/resultados-2026` nem cria destino C02. O exemplo abre no DF e oferece o botão de votos por RA; o diálogo usa somente regiões e totais sintéticos, sem consultar o arquivo oficial.

### Agenda

Agenda privada usa eventos do cliente. Agendas públicas consultam Câmara e Senado. A existência de evento público não confirma presença do parlamentar.

O [adapter local C02 da Agenda Oficial](../specs/stitch-agenda-oficial-api-v1.md) lê compromissos do tenant e fontes da Câmara, Senado e STF, e grava compromissos com revisão e recibo. O gate inicia desligado. A listagem percorre o tenant em lotes e sinaliza cobertura parcial se uma linha legada inválida impedir confirmação completa. O [adapter local de mobilização](../specs/stitch-agenda-mobilizacao-api-v1.md) separa elenco, contatos e atribuições sob outro gate desligado; sugestão, consumidor operacional e separação de `/agenda` de `/eventos` continuam pendentes.

### Propostas

Planos vêm de arquivos oficiais do TSE e são validados por eleição, cargo, território e candidato. Plano de governo não deve ser inventado para cargo sem essa modalidade. PDF pode continuar disponível mesmo quando extração de texto falhar.

No gabinete C02, `/propostas` apresenta a comparação do legado com cargo, estado, município, até quatro candidaturas e trechos filtrados por tema. O Next.js consulta `proposalCities`, `proposalCandidates` e `proposalDocument` exclusivamente pela Callable `mandatoElectoralPlans` v1, que exige `legislativo.planos-eleitorais.read` antes e após a chamada ao TSE. A seleção vinda do Mapa Territorial usa os parâmetros `cargo`, `uf`, `municipio` (código IBGE) e `nome`; o documento é vinculado ao código TSE retornado pela busca. PDFs e acervo oficial permanecem acessíveis quando a extração textual falha. Erro de fonte, recorte vazio e falta de texto pesquisável não comprovam ausência de propostas.

O destino só é anunciado quando o gate estiver ativo; ele inicia desligado. No C02 v2, `assessor_legislativo` recebe a leitura eleitoral, limitada pelo teto C10 quando houver plano. O fluxo legado continua em `mandatePublicData` apenas para gabinetes fora da política v2. Produção legislativa C06 ocupa `/legislativo/producao`, conforme o [mapa de transição](../specs/stitch-resultados-noticias-transicao-c02.md).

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

Implementação do backend: autorização em `functions/src/mandate-public.ts`, integração isolada em `functions/src/mandate-web-news.ts` e cache em `functions/src/mandate-web-news-cache.ts`. Regressões de RSS/HTTP, identidade, autorização, listagem HTML/escape, datas UTC, links seguros, indicadores de cache, preservação da lista em erro e respostas tardias entre tenants: `functions/test/mandate-web-news.test.cjs`. Relógio falso, vazio cacheado, fronteira de expiração, isolamento, concorrência, retomada/fencing e liberação após falha: `functions/test/mandate-web-news-cache.test.cjs`.

### Retratos e representantes

Fotos e catálogos usam identificadores oficiais. Ausência ou falha técnica deve ser exibida sem substituir a imagem por outra pessoa.

## Fontes e arquivos

- Backend: `functions/src/mandate-public.ts`, `mandate-content.ts`, `mandate-communication.ts`, `tse-proposal-archive.ts`.
- Histórico eleitoral: arquivos TSE arquivados no backup da retirada do Vite.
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
