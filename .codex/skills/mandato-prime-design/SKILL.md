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
