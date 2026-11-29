# Sistema visual — Biblioteca 2

## Contexto e objetivos

A Biblioteca 2 é a referência visual para a migração gradual das interfaces React/Vite. Os 20 padrões do protótipo são famílias conceituais, não uma meta de quantidade de arquivos. Preserve funcionalidades, autorização, contratos de dados e os significados de cada estado. A [referência interativa](assets/biblioteca-2.html) é um artefato estático com dados fictícios; não é uma rota ou biblioteca de produção. O [plano de migração](plano-migracao-visual-biblioteca-2.md) registra o inventário, a sequência e os critérios por lote.

Os tokens com prefixo `--b2-` ficam em `public/biblioteca-2-tokens.css`, compartilhado pelo painel, landing e páginas legais estáticas. `app/biblioteca-2.css` contém a adaptação das primitivas e composições. A preferência continua em `.dark` e `gc-theme`. `PresentationScope`, em `components/ui/presentation-scope.tsx`, delimita a apresentação das páginas e transmite a adoção aos portais React de Dialog, AlertDialog, Sheet, Select, Combobox, Popover e Tooltip; não transmite dados, autorização ou ações.

O conteúdo autenticado e as composições de Campanha, Mandato, Emendas, Resultados, Estratégias, Financeiro, Reembolsos e Administração adotam esse escopo. Login, convites, complemento e estados globais também o usam. Os adaptadores preservam layouts e classes de domínio e alinham superfícies, controles, tabelas, foco e textos auxiliares. Isso representa adoção da base visual; não certifica a matriz de aceite de cada tela. A revisão visual autenticada completa permanece pendente no [plano](plano-migracao-visual-biblioteca-2.md).

## Catálogo React e adoção

`firebase-app/biblioteca-2-dev.html` é a entrada local do catálogo React. Abra `/biblioteca-2-dev.html` no servidor Vite; a entrada não está no build publicado. Ela usa somente fixtures, não importa Firebase e não monta o painel de testes de entrega. Exemplos incluem erro/ajuda de campo, campos longos, seleção simples/múltipla com portal, checkbox, radio, switch, estados, indicadores, coleção de entidades, gráfico com tabela equivalente, proveniência e diálogo com corpo rolável.

`npm run dev:biblioteca-2` inicia a prévia isolada na porta 5193, usando `vite.biblioteca-2.config.ts`. `/biblioteca-2-scenarios.html` monta os componentes de Acompanhamento, Beneficiários e shell com o transporte fictício `tests/fixtures/biblioteca-2-transport.ts`. Os imports do cliente Firebase e de Callables são substituídos apenas nessa configuração. As gravações ficam em memória, e nenhuma fixture habilita testes de entrega. `?scenario=empty`, `?scenario=error` e `?scenario=partial` exercitam resultados específicos. O build dessa configuração fica em `.local/biblioteca-2-fixtures`, separado de `firebase-dist`.

Cada cenário usa um tenant fictício próprio para que o cache de sessão existente não reutilize uma resposta de outro cenário. A fixture vazia mantém os valores sem evidência como indisponíveis e as contagens de alertas coerentes com suas listas. As entradas de desenvolvimento desmontam a raiz no descarte por HMR; isso não altera o ciclo de vida da entrada publicada.

O mesmo catálogo de cenários inclui dashboard de Emendas, visão geral e rede de Campanha e um formulário longo. `/biblioteca-2-routes.html?route=/apoiadores` monta o shell e as páginas reais com o SDK fictício `tests/fixtures/biblioteca-2-sdk.ts`. `mode=mandate`, `profile=leader`, `profile=platform`, `profile=visitor` e `tenant=paused` oferecem contextos sintéticos; não são testes de autorização do backend. A configuração isolada bloqueia o carregamento do cliente Firebase real, inclusive a importação relativa do cliente de fontes de Mandato. Escritas do SDK são recusadas e as ações não implementadas de Callables retornam erro explícito. Geometrias, imagens e fontes públicas ainda podem ser carregadas pelos componentes que já as consultam.

As leituras de banco, pagamentos, Estratégias, Instagram, WhatsApp, Reembolsos e histórico de Pesquisa têm respostas mínimas de vazio ou não configurado nessa prévia, sem habilitar suas ações de gravação. Para o público, `route=/a/fixture-a&profile=visitor` mostra convite ativo; outro slug mostra inativo. `route=/completar/fixture-person/fixture-token&profile=visitor` mostra os campos ausentes de um cadastro fictício. Parâmetros próprios da rota devem ser codificados dentro de `route`, como `route=%2Fcompletar%3Ftenant%3Db2-fixture&profile=visitor`. O complemento, o cadastro e o redirecionamento real não são executados pela fixture.

O shell de apresentação fica em `components/patterns/app-shell.tsx`. Rotas, consultas, perfis e ações continuam fornecidos pelo chamador autenticado. No celular, a navegação usa Sheet com foco contido e retorno explícito ao acionador. Em desktop, preserva o sidebar de Campanha e a expansão por foco/ponteiro do Mandato. As identidades visuais do cliente permanecem no conteúdo fornecido pelo shell.

`components/patterns/presentation.tsx` fornece `Surface`, `PageHeader`, `Toolbar`, `Field`, `Metric`, `StatusMessage`, `Provenance`, `ContextualLink`, `Disclosure` e `OverlayBody`. `multi-select.tsx` compõe a seleção múltipla Base UI. `data-display.tsx` fornece selo com tom explícito, coleção, anatomia de entidade e moldura de gráfico com dados equivalentes fornecidos pelo domínio. Nenhum desses componentes consulta dados ou resolve permissões.

Use `PresentationScope` nas composições que precisam transmitir a adoção aos portais. `.b2` continua disponível para apresentações independentes; nesse caso o popup deve recebê-la explicitamente. `Field` associa um controle ao label, ajuda e erro por ID, preservando os IDs e `aria-describedby` do consumidor. Os formulários de cadastro e agenda também associam os rótulos existentes por IDs estáveis de `useId`. O tipo do valor financeiro permanece responsabilidade do domínio: `Metric` recebe o conteúdo já formatado e não converte ausência em zero.

A apresentação de Campanha extraída em `app/campaign-overview.tsx` não importa Firebase. Mantém o resumo recebido como prioridade sobre o cálculo local, os filtros de pessoas ativas e o modelo da rede. A rede radial e as bolhas possuem consulta equivalente em lista; a lista radial inclui os níveis ocultos pelo zoom. O comparativo financeiro de Emendas mantém os mesmos valores em tabela e não soma dotação, empenho e pagamento como partições.

O centro da rede recebe o nome curto da marca do tenant do chamador; não introduz nome fixo da biblioteca. No Financeiro, campos simples usam associação nativa de rótulo e os seletores de dia/mês/ano ficam agrupados por legenda, conservando seus nomes individuais. O botão de alertas recebe o usuário já fornecido pelo shell e o repassa à chave de cache existente por usuário/tenant.

A Agenda recebe a mesma identidade do tenant, com fallback genérico, preservando os tipos de calendário existentes. A seleção de período tem nome acessível e valor legível. Textos de perfil e mensagens das IAs de Estratégias/Instagram têm nomes acessíveis; o link do grupo tem label visível associado. A linha de ações de lideranças quebra quando falta largura.

No convite público móvel, a marca aparece no cabeçalho e as escolhas de participação ocupam linhas próprias. O cartão mantém o material B2 sobre a arte da campanha com sombra adaptada ao fundo da marca. O endereço de comunidade, embora somente leitura, tem rótulo associado. Diálogos com corpo em `div`, além dos que usam `form`, mantêm rolagem interna e ações alcançáveis.

### Implementação das 20 famílias

| Famílias | Composição adotada |
| --- | --- |
| A01–A04 | Button; links contextuais e links oficiais existentes; Tabs/Toggle e filtros com `aria-pressed`; ListPagination e navegação de detalhes. Filtro não recebe semântica de aba. |
| F01–F02 | Field, Input, Textarea e controles especializados existentes; Select, MultiSelect, Combobox, checkbox, radio e switch. Datas, dinheiro e anexos conservam máscaras e validações do domínio. |
| S01 | SemanticBadge e selos específicos de programa, emenda e operação; o domínio continua determinando texto e tom. |
| L01–L05 | PageHeader, Toolbar, Disclosure, Surface e Collection; cabeçalhos, filtros e coleções específicos preservam suas estruturas quando já adequadas. |
| D01–D04 | Metric, EntityCard e cards de domínio; ChartFrame e renderizadores existentes; tabelas semânticas e contêineres de rolagem. Não há um gerador universal de entidades ou tabelas. |
| O01–O02 | Dialog, AlertDialog e Sheet com a base Base UI; Tooltip e Popover. Drawer não possui consumidor ativo identificado e permanece disponível como primitiva, sem nova rota. |
| E01–E02 | StatusMessage e estados específicos; Provenance e blocos de fonte/consulta/cobertura existentes. A adaptação visual não substitui os modelos de evidência. |

Verifique os tipos do catálogo e das composições com `npx tsc -p tsconfig.biblioteca-2.json`. Essa checagem é limitada ao catálogo e suas dependências; não certifica os tipos de todo o frontend.

## Tokens e fundamentos

| Fundação | Regra para produção |
| --- | --- |
| Temas | Névoa azul e Azul ardósia usam a preferência `gc-theme` e a classe `.dark` existentes. Portais recebem o mesmo tema. Não introduza outro seletor independente. |
| Superfícies | Página, container pai, card filho, controle, seleção e proveniência têm tokens próprios. Gradientes por nível são permitidos; preserve a distinção entre pai e filho. |
| Extrusão | Combine sombra clara e escura em escalas proporcionais. A sombra inset comunica pressão ou conteúdo embutido. Glow neon tem token separado e não substitui relevo ou contraste. |
| Cores | Distinga ação, link, conteúdo, ajuda e semântica. Mantenha aliases de produção como `--background`, `--card`, `--primary` e `--muted-foreground` durante a migração. |
| Tipo | Manrope 400/500/600/700/800 com arquivos reais. Corpo e ajuda usam peso 400; títulos, ações e valores podem usar pesos maiores. Ajuda: 14px, entrelinha 1,65; metadados compactos: pelo menos 12px. |
| Geometria | Ritmo compacto por tokens, raios por família e alvo interativo de 44 × 44px. O layout se adapta sem encolher o alvo. |
| Movimento | Transições curtas de 150–200ms, com deslocamentos pequenos e redução por `prefers-reduced-motion`. Superfícies estáticas não animam continuamente. |

No tema claro, links contextuais usam azul vivo; no escuro, ciano. Neon escuro se limita a destaques e indicadores. Descrições, ajuda, fontes e legendas permanecem nítidas, sem halo. Verde, violeta, amarelo e ciano têm papéis distintos; cor sozinha nunca define o estado. As cores e gradientes exatos do protótipo são ponto de partida: valide contraste nos extremos relevantes de cada gradiente antes de promover um token a produção.

Os links da implementação usam `#0757af` no claro e `#74edff` no escuro, ajustados em relação à referência para manter texto normal legível. `tests/biblioteca-2-contrast.test.mjs` verifica conteúdo, ajuda, links e ação nos limites conservadores das superfícies, combinando extremos lineares e opacidade máxima/transparente dos radiais. Esse teste não certifica SVGs, imagens, todos os selos ou sobreposições de CSS de domínio. Seletores nativos existentes conservam teclado e eventos do navegador e recebem indicador decorativo à esquerda; em cores forçadas, reaparece o indicador nativo.

`--b2-control-edge` identifica campos e controles selecionáveis; `--b2-line` continua reservado às divisórias decorativas. O contraste mínimo calculado da borda é 3,279:1 no claro e 3,205:1 no escuro, nos mesmos limites conservadores das superfícies. Foco recebe verificação mínima de 3:1. Os tokens `--b2-critical`, `--b2-success` e `--b2-warning` mantêm texto de estado acima de 4,5:1 nesses limites e alimentam os adaptadores de semântica e erros. Checkbox e radio têm desenho de 24px com área adicional de ponteiro de 44px; switch tem área de 44 × 44px. A posição e o preenchimento distinguem os estados além da cor.

O relatório exportado usa fundos sólidos e paleta própria para impressão, mantendo as cores de cada etapa nos dois temas. `tests/amendments-pdf-report.test.mjs` cobre contraste do texto e dos selos sobre seus fundos compostos, além de recorte, opções, múltiplos anos e distinção entre zero e indisponível. As regras de impressão mantêm títulos com o conteúdo seguinte e cada comparação de emenda na mesma página quando cabe. A conferência em renderizador de PDF e a impressão nativa do navegador são evidências separadas.

## Regras por componente

- Ações e formulários: reutilize `components/ui` e suas primitivas acessíveis. Botão primário, secundário e de ícone conservam rótulo, foco, estados pressionado, desabilitado, carregando e erro. Campo mantém label persistente, ajuda e erro associados. Seleção simples e múltipla preserva teclado, Escape, clique externo e foco; fallback nativo quando a API visual não for suportada.
- Composições: cabeçalho, barra de trabalho, superfície, coleção, indicador, selo, mensagem e proveniência podem ser extraídos quando houver responsabilidade clara ou uso repetido. APIs pequenas com slots e variantes finitas. A aparência não decide tenant, consulta ou permissão.
- Expansão: indicador à esquerda, `aria-expanded` e `aria-controls` quando o acionador for botão. Preserve exclusividade em accordion e independência em disclosures. Conteúdo aberto usa superfície inset e movimento reduzido.
- Sobreposições: preserve `Dialog`, `AlertDialog`, `Sheet` e `Drawer` com suas semânticas distintas. Cabeçalho e ações ficam acessíveis enquanto o corpo rola; foco inicial, Escape, fechamento e retorno ao acionador são verificados. Confirmações críticas e formulários alterados mantêm seus guardrails.
- Dados: valores ausentes, zero confirmado, parcial, indisponível e erro têm apresentações diferentes. Gráficos vinculam cor à chave da métrica e oferecem valores em texto ou tabela; mapas mantêm lista equivalente e legendas do recorte real. Proveniência preserva fonte, data de publicação, data de consulta e limites.

## Acessibilidade e aceite verificável

- Texto normal alcança contraste ≥4,5:1 e texto grande ≥3:1 nas superfícies reais. Controles e foco cumprem o critério aplicável; o glow não entra no cálculo.
- Foco é visível por teclado e não depende da sombra. Controles têm nome acessível, estados semânticos e alvo de 44 × 44px neste projeto.
- Verifique teclado, ponteiro, toque, movimento reduzido, zoom de 200%, 390px/768px/1440px, textos longos, ambos os temas e portais.
- Consulte os estados inicial, loading, vazio, sem correspondência, erro, parcial, desatualizado e sucesso. Não represente falha de fonte como ausência factual, nem aceite do provedor como entrega ou leitura.

## Conteúdo e tom

Comece pelo que a pessoa quer saber. “Quem está cadastrado neste CNPJ?” cabe quando a resposta é um cadastro; estados operacionais usam descrições diretas, como “Não foi possível atualizar. O resultado anterior continua disponível. Tente novamente.” A ajuda acrescenta informação ao rótulo. Mensagens financeiras e limites de fonte preservam o significado completo.

## Antipadrões e migração

Não copie o CSS acumulado do protótipo para o stylesheet global. Não introduza uma segunda biblioteca de primitivas, um modo visual permanente em paralelo, cores por posição de gráfico, gradientes fictícios em mapas reais ou animação de card estático. Migre primeiro uma composição e depois seus consumidores equivalentes; remova legado somente após conferir referências e comportamento. A [matriz de rotas e perfis](plano-migracao-visual-biblioteca-2.md#3-inventário-de-páginas-e-rotas) guia a cobertura.

## Checklist de QA

- [ ] Tokens, gradientes e extrusão conferidos nos dois temas e em portais.
- [ ] Estados padrão, hover, foco, pressionado, selecionado, desabilitado, loading e erro conferidos conforme o controle.
- [ ] Contraste, teclado, leitor de tela representativo, alvo, zoom, movimento reduzido e responsividade verificados.
- [ ] Ausência, zero, parcial, fonte, período, tenant e usuário preservam significados e escopos.
- [ ] Navegação, diálogos, tabelas, gráficos, mapas, impressão e textos longos revisados no lote afetado.
