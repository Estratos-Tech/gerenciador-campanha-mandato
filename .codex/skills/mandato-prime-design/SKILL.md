---
name: mandato-prime-design
description: Criar ou revisar telas e componentes do Mandato Prime no estilo Spatial UI / Soft Premium da biblioteca Stitch fornecida pelo usuário. Use para design visual e implementação de interface deste projeto; não aplique a outros produtos.
---

# Design do Mandato Prime

Esta skill traduz a biblioteca `stitch_design_system_component_library (2).zip` em decisões de design reutilizáveis. Leia [a referência visual](references/design-system.md) ao desenhar ou revisar uma interface. Ela resume os arquivos reais do ZIP; o pacote não contém os `components/*.html` citados em seu Markdown.

## Como aplicar

1. Identifique o tipo de tela e escolha os padrões da referência: hierarquia tipográfica, superfícies, ações, controles, cartões e estados. Preserve a composição espacial e a semântica das cores; evite reproduzir literalmente dados de demonstração do ZIP.
2. Para implementação neste repositório, consulte `frontend/src/app/globals.css`, `frontend/src/app/layout.tsx`, `frontend/src/components/ui/SpatialPrimitives.tsx` e uma tela vizinha. Reutilize tokens e primitivas existentes. Quando a biblioteca Stitch e o código ativo divergirem, corrija a transposição conforme `DESIGN.md`; não altere tokens globais só para uma tela.
3. Para uma especificação visual, descreva anatomia, variantes, estados e comportamento responsivo dos componentes. Para código, implemente estados de foco, hover, seleção, desabilitado, carregamento, erro e vazio conforme cada controle; confira tema claro e escuro e largura móvel.
4. Mantenha texto de interface objetivo em `pt-BR`, numerais tabulares para valores e fonte monoespaçada para identificadores. Dados sintéticos de maquetes devem ser identificados como prévia. Não apresente uma ação financeira, sincronização ou envio como concluído sem resultado real.

Siga o `AGENTS.md` do repositório e o `frontend/AGENTS.md` quando editar o projeto. A biblioteca do ZIP é referência visual; código, contratos e permissões do repositório continuam definindo o comportamento da aplicação.

## Autoridade visual vigente

Leia `DESIGN.md` antes da execução. O projeto original DESIGN_V2 é a fonte visual exclusiva. Novas mudanças são geradas no Stitch pelo plugin/MCP, exportadas e identificadas por projeto, tela, revisão e variante. Transponha usando os componentes compartilhados. Compare lado a lado, nos mesmos temas e dimensões, e registre as capturas. Desvios de implementação são corrigidos conforme a referência. Mudanças de desenho voltam ao projeto original e exigem nova exportação. Os tokens e nós Figma desta skill são referências históricas da implementação.

## Biblioteca visual de componentes

Use as páginas de revisão como catálogo executável antes de criar uma composição nova. Todas as páginas são públicas e usam os componentes reais exportados por `@/design-system`:

O catálogo completo, com a matriz de decisão, props, variantes, estados, semântica e exemplos de uso, está em [references/component-library.md](references/component-library.md). Leia-o quando a tarefa envolver escolha, composição ou migração de componentes; ele é a referência operacional desta skill.

- `/biblioteca-componentes/atomos` — átomos e moléculas: `SpatialText` para hierarquia tipográfica, `SpatialButton` para ações, `SpatialSegmented` para seleção exclusiva, `SpatialBadge` para estados compactos, `SpatialInput` para entradas com ícone/validação, `SpatialSkeleton` para carregamento estrutural, `SpatialMetricCard` para KPIs, `SpatialPredictionCard` para projeções, `SpatialKanbanCard` para registros operacionais e `SpatialTelemetry` para proveniência de fontes.
- `/biblioteca-componentes/botoes` — controles interativos: `SpatialButton` para mutação/abertura, `SpatialIconButton` para ação somente com ícone e nome acessível, `SpatialToggleButton` para estado binário, `SpatialChip` para filtro removível, `SpatialSwitch` para preferência, `SpatialCheckbox` para seleção múltipla e `SpatialRadioCard` para escolha exclusiva com descrição.
- `/biblioteca-componentes/formularios` — entrada e consulta: `SpatialInput` para texto e valores, `SpatialMultiSelect` para seleção pesquisável com múltiplos valores e chips removíveis, `SpatialSelectField` para seleção exclusiva com dropdown customizado, `SpatialTextarea` para notas, `SpatialSlider` para valores contínuos, `SpatialFileUpload` para seleção de arquivo sem afirmar upload concluído e `SpatialField` para associar label, ajuda e erro ao controle. Use `type="date"` para datas de negócio e `type="time"` para horários; ambos mantêm o input nativo como contrato de formulário, mas recebem a apresentação Spatial de ícone, foco, validação e tema. Em buscas com múltiplos resultados, use `trigger="input"` para que o próprio campo seja o gatilho; o painel deve ter a mesma largura do campo e as opções devem manter o checkbox no início da linha. Em selects, use `SpatialSelectField` em vez de `<select>` cru quando a lista precisar de descrição, estado selecionado ou menu visual consistente; o dropdown usa `role="listbox"`, opções com `role="option"`, `aria-selected`, descrição empilhada e check visual, sempre com a mesma largura do campo de acionamento.
- `/biblioteca-componentes/modais` — sobreposições: `SpatialDialog` é o shell único para consulta, detalhe, confirmação e formulário; use `size` para densidade/volume de conteúdo e mantenha o conteúdo de domínio no consumidor. O modal-base usa `<dialog>` nativo, backdrop jateado, cabeçalho com título/descrição, rolagem interna, rodapé opcional, Escape, fechamento por backdrop configurável, `aria-labelledby`, `aria-describedby`, `aria-busy` e retorno de foco.
- `/biblioteca-componentes/cards` — contenção e elevação: `SpatialMetricCard` para uma métrica independente, `SpatialPredictionCard` para cenário/recomendação, `SpatialKanbanCard` para registro operacional, `SpatialDisclosure` para detalhe sob demanda e `SpatialPanel` para container estrutural. Histórico usa eventos com horário/fonte explícitos; assistente separa recomendação de confirmação. Consulte também a skill `mandato-prime-cards` para regras semânticas e estados.

As imagens duplicadas fornecidas para a referência possuem aliases equivalentes: `/biblioteca-componentes/atomos-1`, `/biblioteca-componentes/atomos-2`, `/biblioteca-componentes/botoes-1`, `/biblioteca-componentes/botoes-2` e `/biblioteca-componentes/formularios-1`. Elas compartilham a mesma implementação para evitar divergência entre cópias visuais.

### Semântica de composição

- Ação local, confirmação, abertura de modal e mutação usam `SpatialButton`; `primary` é a ação dominante, `secondary` uma operação positiva auxiliar, `outline` uma alternativa, `ghost` uma ação discreta e `destructive` remoção/revogação.
- Navegação usa `SpatialLinkButton`, preservando link, teclado, abrir em nova aba e prefetch. Não use botão para trocar URL.
- Seleção exclusiva usa `SpatialSegmented` ou `SpatialTabs`; o valor ativo deve ser controlado e exposto por `aria-pressed` ou `aria-selected`. O item ativo do seletor de exercício é superfície translúcida elevada, não gradiente azul.
- Campos de data e hora usam `SpatialInput` com `type="date"` ou `type="time"`, label explícito, valor controlado quando fizer parte do estado da tela e ajuda/erro associados ao campo. A data representa um dia ou prazo; a hora representa um horário sem inventar fuso. Não use texto mascarado como substituto do valor nativo e não troque o ícone por um botão separado sem necessidade.
- Seleção exclusiva com lista curta usa `SpatialSelectField`: o campo de acionamento é um botão semântico, abre um dropdown não modal com a mesma largura, fecha ao escolher ou perder o contexto, conserva o valor selecionado no campo e expõe a opção ativa com `aria-selected`. Cada opção pode ter `label` e `description`; a descrição fica abaixo do nome e nunca substitui o rótulo. Use `matchTriggerWidth` para preservar a relação visual entre campo e painel.
- Filtros removíveis usam `SpatialChip` e exigem `removeLabel`. Ações somente com ícone usam `SpatialIconButton` e exigem `aria-label` ou `label` que descreva o efeito.
- Estados de dados usam `SpatialBadge`, `SpatialAlert`, `SpatialEmptyState` e `SpatialSkeleton` com texto explícito; cor nunca é o único sinal. `SpatialTelemetry` diferencia fonte consultada, parcial, indisponível e não consultada.
- Formulários preservam controles nativos e associam erro/ajuda ao campo. `loading` bloqueia nova ativação e anuncia `aria-busy`; não substitua o estado por uma mensagem de sucesso antecipada.
- Sobreposições usam `SpatialDialog` para todos os conteúdos centralizados; confirmação, formulário, detalhe e consulta são variações de conteúdo, não shells diferentes. Use uma gaveta lateral somente para navegação ou contexto persistente; `Popover/Dropdown` não recebe `aria-modal="true"` porque não bloqueia a página.
- Cards devem usar o elemento semântico correspondente ao conteúdo e nunca depender apenas de cursor glow ou cor. Métricas são dados, predições são insights, Kanban é registro operacional, disclosure é conteúdo secundário expansível e painel é agrupamento estrutural.
