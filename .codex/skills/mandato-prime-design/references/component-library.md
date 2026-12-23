# Catálogo de componentes Mandato Prime

Este catálogo descreve os componentes que existem no código e as páginas que os demonstram. Antes de criar uma composição, escolha o componente pelo significado do conteúdo e reutilize a implementação compartilhada; não replique classes ou shells localmente.

## Rotas de revisão

| Rota | Conteúdo | Use para conferir |
| --- | --- | --- |
| `/biblioteca-componentes` | Visão geral interativa | tokens, ações, seleção, estados vazio/carregando e alertas |
| `/biblioteca-componentes/atomos` | Átomos e moléculas | texto, botões, badges, inputs, skeletons, métricas e telemetria |
| `/biblioteca-componentes/botoes` | Interações | botões por intenção, ícones, toggle, chip, switch, checkbox e radio card |
| `/biblioteca-componentes/formularios` | Formulários | input, select, multiselect, textarea, slider, upload, data e hora |
| `/biblioteca-componentes/modais` | Sobreposições | consulta, detalhe, confirmação e formulário no mesmo shell |
| `/biblioteca-componentes/cards` | Contenção | métricas, predição, Kanban, disclosure, histórico, assistente e painel |

As rotas `atomos-1`, `atomos-2`, `botoes-1`, `botoes-2` e `formularios-1` são aliases visuais e devem compartilhar a mesma implementação das rotas principais.

## Regras rápidas de escolha

| Necessidade | Componente | Semântica |
| --- | --- | --- |
| Executar mutação, abrir modal ou confirmar | `SpatialButton` | `<button>`; verbo explícito |
| Navegar para outra rota | `SpatialLinkButton` | `<a>`/Next `Link`; não use botão |
| Ação apenas com ícone | `SpatialIconButton` | exige `aria-label` que descreva o efeito |
| Escolha exclusiva entre áreas/painéis | `SpatialTabs` | `tablist`, `tab`, `aria-selected`, `tabpanel` |
| Escolha exclusiva curta | `SpatialSegmented` | grupo com `aria-pressed` |
| Filtro binário ou estado selecionável | `SpatialToggleButton` | botão controlado com `aria-pressed` |
| Seleção múltipla removível | `SpatialMultiSelect` | `listbox`, `aria-multiselectable`, chips e checks |
| Select com descrição | `SpatialSelectField` | botão de acionamento + `listbox`/`option` |
| Conteúdo centralizado sobre a página | `SpatialDialog` | `<dialog>`, foco, Escape e retorno de foco |
| Métrica isolada | `SpatialMetricCard` | `article` de dado, não botão |
| Registro operacional | `SpatialKanbanCard` | `article` com referência, status e valor |
| Conteúdo secundário expansível | `SpatialDisclosure` | `<details>`/`<summary>` |
| Estado sem resultados | `SpatialEmptyState` | explica o vazio e oferece ação opcional |
| Carregamento de tela inteira | `LoadingIndicator fullScreen` | padrão de espera com spinner circular em looping e mensagem contextual |
| Espera de consulta ou seção | `LoadingIndicator` (`compact` quando adequado) | toda mensagem “Carregando…” acompanha o spinner compartilhado |
| Reserva de estrutura | `SpatialSkeleton` | complemento visual durante o carregamento |

## Primitivas de `@/design-system`

### Ações e navegação

- `SpatialButton({ variant, size, loading, loadingText, icon })`: ação local. Variantes: `primary` para ação dominante, `secondary` para confirmação positiva auxiliar, `outline` para alternativa, `ghost` para ação discreta e `destructive` para remoção/revogação. Tamanhos: `sm`, `md`, `lg`, `icon`. `loading` desabilita o botão, aplica `aria-busy` e deve usar texto de progresso que não afirme sucesso.
- `SpatialIcon({ name })`: ícone decorativo do catálogo. Mantenha `alt=""`/`aria-hidden` e nunca use o ícone como único nome de uma ação.
- `SpatialIconButton({ icon, label, aria-label })`: ação sem texto visível. Sempre informe `label` ou `aria-label`, por exemplo `aria-label="Copiar identificador"`.
- `SpatialLinkButton({ href, variant, size, icon })`: link interno com aparência de botão. Use para mudança de URL, preservando abrir em nova aba, histórico e prefetch.
- `SpatialToggleButton({ pressed, onPressedChange })`: estado binário ou filtro exclusivo. O valor é controlado e exposto por `aria-pressed`; não use para navegação entre URLs.
- `SpatialActionGroup({ align })`: agrupamento de ações relacionadas. Use `align="start|center|end|between"`; mantenha ações com a mesma intenção próximas e separe a primária das destrutivas.

### Seleção e navegação interna

- `SpatialTabs({ label, value, items, onChange, idPrefix })`: alterna painéis relacionados na mesma página. Cada item tem `value`, `label` e opcionalmente `disabled`. O componente gera `role="tablist"`, `role="tab"`, `aria-selected`, `aria-controls` e `tabIndex`; suporta `ArrowLeft/Right`, `ArrowUp/Down`, `Home` e `End`. Use `idPrefix` quando os painéis consumidores precisarem de IDs previsíveis.
- `SpatialSegmented({ label, value, options, onChange })`: escolha exclusiva compacta, como exercício ou densidade. Use quando não houver painel com semântica de tabs; o item ativo é superfície elevada, não gradiente azul.
- `SpatialBadge({ tone })`: estado compacto e não interativo. Tons: `primary`, `secondary`, `tertiary`, `error`, `neutral`. Sempre mantenha texto do estado; cor não é sinal único.
- `SpatialChip({ tone, onRemove, removeLabel })`: filtro/valor removível. Só inclua `onRemove` quando a remoção for permitida e forneça `removeLabel` contextual.
- `SpatialCheckbox({ label })`: seleção múltipla nativa estilizada; use em grupos pequenos e associe o rótulo diretamente.
- `SpatialSwitch({ label })`: preferência binária persistente; expõe `role="switch"`. Não use para filtros de tabela.
- `SpatialRadioCard({ label, description })`: escolha exclusiva com descrição empilhada. Use dentro de um grupo de radios controlado.

### Texto, entrada e estados

- `SpatialText({ variant })`: escala tipográfica semântica: `display`, `headline`, `heading`, `title`, `body`, `label`, `mono`. Use `mono` para IDs, códigos e telemetria; use numerais tabulares para valores.
- `SpatialInput({ icon, prefix, suffix, valid, mono })`: input nativo com apresentação Spatial. Use `type="date"` e `type="time"` para datas/horas de negócio; não substitua o valor nativo por máscara textual.
- `SpatialSelect`: `<select>` nativo estilizado. Use apenas quando a lista não precisar de descrição, estado customizado ou menu visual; caso contrário, prefira `SpatialSelectField`.
- `SpatialTextarea({ showCount })`: notas e conteúdo multilinha. Use `showCount` com `maxLength` quando o contrato tiver limite.
- `SpatialField({ label, help, error, children })`: associação de label, ajuda e erro ao controle. O callback recebe `id`, `describedBy` e `invalid`; repasse esses valores ao input.
- `SpatialThemeSwitch({ dark, onChange })`: alternância global Claro/Escuro. Use somente para o tema da interface, não para preferências locais.
- `SpatialSkeleton`: reserva a geometria de conteúdo durante carregamento; não use como mensagem de erro ou vazio.
- `SpatialAlert({ tone, title, action })`: mensagem de estado (`info`, `success`, `warning`, `error`) com anúncio assistivo. O texto deve explicar o estado e a próxima ação.
- `SpatialEmptyState({ title, description, icon, action })`: ausência honesta de dados; diferencie vazio de erro, falta de permissão e carregamento.

### Contenção e dados

- `SpatialPanel({ padding, elevation })`: container estrutural sem semântica de dado. Use `padding="none|md|lg"` e `elevation="card|overlay"` conforme a hierarquia.
- `SpatialMetricCard({ label, value, detail, tone, badge, icon })`: uma métrica independente com valor dominante, contexto e status.
- `SpatialPredictionCard({ label, title, children, badge, actions })`: cenário, projeção ou recomendação; separe insight de confirmação operacional.
- `SpatialKanbanCard({ reference, title, status, amount, note, priority, actions })`: registro operacional com referência técnica, status, valor e nota.
- `SpatialDisclosure({ title, children, defaultOpen })`: detalhe sob demanda. Use para reduzir densidade inicial, mantendo `summary` descritivo.
- `SpatialTelemetry({ sources, label })`: proveniência de fontes. Cada fonte usa `ok`, `partial`, `error` ou `not_consulted`; nunca transforme indisponibilidade em confirmação.
- `SpatialHistoryPanel({ title, items })`: histórico de eventos com `id`, `label` e `time`; exiba horários/fontes explícitos quando forem relevantes.
- `SpatialAssistantPanel({ title, children, onSend, busy })`: assistente contextual. A recomendação não confirma uma operação; `busy` bloqueia novo envio e anuncia o estado.

## Moléculas e componentes de `components/ui`

- `GlassPanel`: wrapper de `SpatialPanel` com superfície de cartão. Use como contenção de seções de tela; aceita atributos HTML/ARIA (`id`, `role`, `aria-labelledby`).
- `CursorCard`: cartão interativo com brilho de cursor. Use somente em conteúdo realmente interativo e garanta leitura sem o efeito visual.
- `PageHeader`: cabeçalho de tela com eyebrow, título, descrição e ações. Mantenha uma única ação de atualização por nível de contexto.
- `AvatarInitials({ name, size, tone })`: avatar de iniciais (`sm`, `md`, `lg`, `xl`) para identidade visual; é decorativo (`aria-hidden`). Não use para transmitir informação exclusiva.
- `Badge`: adaptador de `SpatialBadge` usado por telas legadas; para código novo, prefira `SpatialBadge` diretamente.
- `Modal`: shell legado compatível. Para novas telas, use `SpatialDialog`; só mantenha `Modal` ao migrar consumidores existentes.
- `SpatialFilterBar`: seção estrutural para filtros relacionados; não substitui o controle semântico de cada filtro.
- `SpatialSelectField({ label, value, options, onChange, help, error, matchTriggerWidth })`: select customizado com descrição e check. O dropdown usa a mesma largura por padrão; mantenha `role="listbox"`/`role="option"` e `aria-selected` fornecidos pelo componente.
- `SpatialMultiSelect({ label, options, value, onChange, trigger, visual, showAvatar, showFooter, chipsPosition, matchTriggerWidth })`: multiselect pesquisável. Use `trigger="input"` quando o próprio input deve abrir/pesquisar; use `visual="people"` para pessoas; `showAvatar={false}` quando fotos não fizerem parte do domínio; mantenha opções selecionadas marcadas e checkbox no início/fim conforme a variante visual.
- `SpatialCheckboxGroup({ label, options, value, onChange })`: grupo de checkboxes com descrição opcional; use para seleção múltipla sempre que não precisar de busca.
- `DropdownPanel({ label, panelLabel, children, matchTriggerWidth, align, fixedHeight })`: shell de dropdown não modal. Fecha com Escape/clique externo, mantém foco e pode igualar a largura do acionador. Não aplique `aria-modal="true"`.
- `CheckboxDropdown`: compatibilidade para filtros com checkbox e busca. Para novos selects pesquisáveis, prefira `SpatialMultiSelect`.
- `LoadingIndicator({ children, fullScreen, compact })`: espera anunciada com `role="status"`, spinner circular em looping, contraste claro/escuro e respeito à preferência de movimento reduzido. Use `<LoadingIndicator fullScreen>Carregando página…</LoadingIndicator>` como padrão de tela inteira e `<LoadingIndicator compact>Carregando membros…</LoadingIndicator>` para espera localizada. Siga a regra obrigatória de carregamento da skill.
- `SpatialPagination({ label, page, pages, total, onPageChange, pending })`: navegação semântica de páginas com `aria-current`, resumo ao vivo e estados anterior/próxima. `pending` bloqueia novas mudanças.
- `ConsultationDialog`: diálogo legado de consulta com toolbar/footer. Para novos diálogos, prefira `SpatialDialog`; preserve `title`, `subtitle`, foco, Escape e botão de fechamento ao manter consumidores antigos.

## Formulários e acessibilidade

- Labels ficam acima do controle; ajuda e erro ficam abaixo e devem ser associados com `aria-describedby` quando o componente consumidor criar o controle manualmente.
- Dropdowns e dialogs não são a mesma coisa: dropdown não bloqueia a página e não recebe `aria-modal="true"`; dialog bloqueia, contém foco e restaura foco.
- Estados selecionado, desabilitado, carregando, erro e vazio precisam de texto ou estado ARIA além da cor.
- Em listas pesquisáveis, o input é o gatilho quando `trigger="input"`, o painel tem a largura do input quando `matchTriggerWidth`, e cada opção mantém checkbox/check visual e descrição abaixo do nome.
- Em tema escuro, use os pares `dark:*` do token correspondente; não combine texto `text-light-*` isolado com superfície escura.

## Páginas, cards e domínios

- Átomos: use para tipografia, ação, badge, input, skeleton, KPI e telemetria.
- Botões/interações: use para ações, filtros, seleção e controles binários; não use `SpatialButton` para navegação.
- Formulários: use para consultas, datas/horas, selects, multiselects, notas, slider e upload. Upload deve mostrar seleção/progresso reais, nunca sucesso presumido.
- Modais: use um único `SpatialDialog` com conteúdo de consulta, detalhe, confirmação ou formulário; varie `size` e conteúdo, não o shell.
- Cards: use métrica para dado, prediction para insight, Kanban para registro, disclosure para detalhe, histórico para eventos, assistente para recomendação e painel para agrupamento.
