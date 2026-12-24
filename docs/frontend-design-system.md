# Implementação do design system

O projeto original Stitch é a autoridade visual conforme o [ADR 070](adr/ADR-070-stitch-fonte-visual.md) e o [fluxo obrigatório](../DESIGN.md). Os componentes em `frontend/src/design-system/` são a implementação compartilhada existente. Os nós Figma abaixo registram sua origem histórica. Novas mudanças visuais seguem a exportação do Stitch, preservando contratos e consumidores.

## Mapeamento histórico da implementação

| Nó | Família | Implementação |
| --- | --- | --- |
| `20:983` | Fundamentos, cores, tipografia, elevação e movimento | `tokens.css` |
| `20:361` | Campos, validação, moeda, seleção, datas, texto, slider e arquivos | `SpatialInput`, `SpatialField`, `SpatialSelect`, `SpatialTextarea`, `SpatialSlider`, `SpatialFileUpload` |
| `20:1209` | Botões, tema, segmentação, chips, checkbox, switch e rádio | `SpatialButton`, `SpatialThemeSwitch`, `SpatialSegmented`, `SpatialChip`, `SpatialCheckbox`, `SpatialSwitch`, `SpatialRadioCard` |
| `20:531` | Superfícies, KPI, cenário, kanban, detalhes, histórico e assistente | `SpatialPanel`, `SpatialMetricCard`, `SpatialPredictionCard`, `SpatialKanbanCard`, `SpatialDisclosure`, `SpatialHistoryPanel`, `SpatialAssistantPanel` |
| `20:732` | Átomos e moléculas, badges, skeleton e telemetria | `SpatialBadge`, `SpatialText`, `SpatialSkeleton`, `SpatialTelemetry` |

`components.css` implementa as variantes e os estados. `SpatialPrimitives.tsx` continua sendo uma camada de compatibilidade: os painéis e badges existentes usam os novos componentes, e cards com cursor usam o mesmo material e os mesmos tokens. Novas interfaces devem importar de `@/design-system`, sem copiar estilos do protótipo.

As moléculas de composição ficam em `SpatialLibrary.tsx`: `SpatialTabs` para alternância sem mudança de URL, `SpatialAlert` para mensagens anunciadas, `SpatialEmptyState` para ausência honesta de dados e `SpatialActionGroup` para agrupamento responsivo de ações. Elas complementam as primitivas sem substituir a semântica nativa de links, formulários ou controles.

As composições de formulário em `components/ui/FormControls.tsx` reutilizam os mesmos tokens e o `DropdownPanel` compartilhado: `SpatialFilterBar` fornece o card temático de filtros, `SpatialSelectField` fornece o dropdown customizado, `SpatialMultiSelect` fornece busca, seleção múltipla e chips removíveis, e `SpatialCheckboxGroup` fornece grupos de permissões/filtros com estados selecionado e desabilitado. Esses componentes preservam os elementos nativos de checkbox dentro de uma apresentação Spatial e não alteram contratos de dados ou autorização.

## Fidelidade e semântica

A implementação herdada utiliza a paleta a seguir; sua correspondência com o Stitch deve ser verificada conforme DESIGN.md: azul executivo `#0A2A72`, esmeralda `#047857`, âmbar `#F59E0B`, erro `#DC2626`, canvas `#EDF3F8` e superfície `#FFFFFF` com transparência conforme o material. Alguns rótulos hexadecimais do quadro de fundamentos divergem dos seus preenchimentos, inclusive contêineres primário/secundário; esses textos demonstrativos não substituem as cores efetivas do design.

Plus Jakarta Sans é usada nos cabeçalhos, Inter nos controles e dados, e Source Code Pro nos identificadores. Raios são 6, 10, 14 e 18 px, com 22 px no shell. Painéis usam vidro a 75%, sobreposições a 85%, blur de 24 px e elevação em três camadas. Movimento usa `cubic-bezier(0.16,1,0.3,1)`, com 120 ms em estados, 200 ms em menus e 280 ms em superfícies. A preferência por movimento reduzido desativa as animações não essenciais.

Ícones exportados pelo Figma são arquivos locais em `frontend/public/assets/figma/design-system/`. `SpatialIcon` conserva suas dimensões originais; pictogramas de 14, 15, 16, 18 e 21 px não recebem redimensionamento global. Dados, situações financeiras e disponibilidade de fontes são sempre fornecidos pelo consumidor; não há números demonstrativos embutidos nos componentes de produção.

## Uso e estados

`SpatialButton` oferece variantes primária, secundária, outline, ghost e destrutiva, tamanhos normal, pequeno e ícone, além de carregamento/desabilitado. Botões de ícone exigem nome acessível no consumidor. `SpatialField` associa rótulo, ajuda e erro ao controle por ID; os campos preservam atributos nativos, validação e callbacks existentes. Valores monetários podem usar prefixo/sufixo e numerais tabulares, sem interpretar códigos ou substituir quantias ausentes por zero.

Checkbox, switch, rádio e slider usam elementos nativos. Seleção de arquivo valida o tamanho configurado e retorna o arquivo ao consumidor; não afirma upload concluído. O assistente invoca o callback fornecido; não inclui transporte nem respostas fabricadas. Telemetria diferencia fonte consultada, parcial, indisponível e não consultada, sem inventar latência.

Selects compartilhados devem usar `SpatialSelectField` em vez do menu nativo quando a tela exigir a apresentação Spatial; o menu é renderizado em sobreposição temática, com foco, Escape e restauração de foco tratados pelo `DropdownPanel`. Multiselects devem usar `SpatialMultiSelect`, que filtra por texto normalizado, mantém a seleção controlada e expõe cada item também como chip removível. `SpatialCheckboxGroup` deve ser usado quando a seleção múltipla precisar de opções visíveis fora de um dropdown.

O shell usa `--mp-page-max-width` e `--mp-page-gutter`, largura que considera bordas e margens automáticas simétricas. O padrão vale para a navegação compartilhada, incluindo Pesquisa Legislativa. Estilos específicos de uma tela não devem deslocar ou ultrapassar esse limite.

## Verificação

A pesquisa e sua janela temporal seguem [o contrato legislativo](specs/mandato-prime-legislative-contract.md). A cobertura automatizada inclui intervalos de décadas sem truncamento, validação de datas, isolamento de consultas, navegação e permissões, geometria do shell, temas e componentes. Testes de fontes usam respostas controladas e não confirmam cobertura integral das APIs externas.

Na Pesquisa Legislativa, os campos compactos têm fundo suave e sem sombra adicional. A lista usa a ementa oficial como título quando o identificador é o único título retornado, sem duplicar o identificador; ementas extensas permanecem disponíveis em “Ementa completa”. Data e órgão são opcionais e vêm das fontes, sem substituir data de publicação por captura. Assistentes ficam no menu lateral ou móvel, sem sobreposição aos resultados. A análise pode ser refeita pela seção de fundamentação. O salvamento automático e os estados de cobertura continuam seguindo o contrato real; não são simulados modo temporário ou tempos de resposta por fonte. A paginação é local, sem ação de recuperação adicional.
