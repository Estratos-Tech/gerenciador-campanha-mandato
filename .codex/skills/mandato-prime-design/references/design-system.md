# Biblioteca visual Stitch: Mandato Prime Spatial UI

Autoridade visual: siga `DESIGN.md` e o projeto original Stitch DESIGN_V2. Esta referência documenta a implementação herdada; não define uma alternativa visual independente.

Resumo curado de `mandato_prime_design_system.md` e das cinco páginas `code.html` do ZIP fornecido pelo usuário. O arquivo `design_700a3a.md` é um guia conceitual geral; sua paleta verde/mint de exemplo não substitui a paleta azul específica do Mandato Prime. As referências a `components/*.html` no Markdown do pacote não correspondem a arquivos incluídos no ZIP.

## Linguagem visual

Interface administrativa calma e densa em informação, com profundidade óptica suave: fundo atmosférico, shell de vidro fosco, cartões elevados e sobreposições/ações em primeiro plano. A luz virtual vem do alto à esquerda; borda superior clara, sombras azuis em camadas e desfoque moderado criam relevo sem prejudicar a leitura. A textura de fundo usa luzes radiais azuis e grade técnica discreta de 48px. Use o brilho que segue o cursor apenas em cartões interativos importantes; o conteúdo precisa permanecer compreensível sem esse efeito.

## Tokens de referência

| Papel | Claro | Escuro | Uso |
| --- | --- | --- | --- |
| Primária | `#0A2A72` | `#A6C5FF` | Marca, navegação ativa, ação primária |
| Fundo | `#EDF3F8` | `#070B16` | Canvas atmosférico |
| Superfície | `#FFFFFF` | `#0D172B` | Conteúdo e cartões |
| Variante de superfície | `#EEF3FB` | `#15233D` | Agrupamentos e controles |
| Texto principal | `#0B1529` | `#F3F6FF` | Conteúdo |
| Texto secundário | `#3E4E6C` | `#AEBBD3` | Legendas e metadados |
| Secundária | `#047857` | `#38D6A2` | Execução paga/liquidada e sinal positivo contextual |
| Terciária | `#F59E0B` | `#FFD817` | Formalização, revisão pendente e destaque |
| Erro | `#DC2626` | `#FF7189` | Erro, retenção e ação destrutiva |

Nos casos de conteúdo sobre cor, use os pares `on-*` dos tokens do CSS. O gradiente `linear-gradient(125deg, #071E52, #0A2A72, #1D4ED8)` vem da biblioteca Stitch; a implementação compartilhada atual usa a cor primária sólida em ambos os temas. Os valores completos de contêineres, contornos e pares de contraste estão em `frontend/src/design-system/tokens.css`.

Tipografia: Plus Jakarta Sans 600–700 para cabeçalhos; Inter 400–600 para interface e dados; Source Code Pro para IDs, códigos e telemetria. Escala principal: display 36/44px (móvel 28/34), headline 24/30 e 18/24, título 15/22, corpo 14/21 e 13/19, rótulos 14/20 e 11/16, mono 12/18. Use `tabular-nums` em moeda, percentuais, contagens e colunas numéricas.

Espaçamento em ritmo de 4/8px: 4, 8, 16, 24 e 32px; separação de seção 48px. Raios: 6px em detalhes pequenos, 10px em botões/inputs, 14px em painéis aninhados, 18px em cartões e diálogos, circular em pills e avatares. O CSS ativo define `sm`, `md`, `lg` e `full`; confirme o mapeamento antes de usar classes.

Movimento: curva `cubic-bezier(0.16, 1, 0.3, 1)`. Estado curto 120ms; menus 200ms; entrada de superfícies 280ms. Animações de entrada e shimmer são discretas; respeite preferência por movimento reduzido.

## Composição e componentes

- **Canvas e shell:** fundo espacial quase fosco; shell com vidro jateado e contorno refletivo; barra superior e navegação lateral persistentes em telas amplas. Em telas estreitas, reduza a navegação e mantenha a ação principal alcançável.
- **Cartões:** superfície translúcida em torno de 75%, blur, borda fina e sombra azul em três camadas. Cartões de KPI combinam rótulo curto, valor dominante, contexto/fonte e status semântico. Cartões de ação podem receber brilho radial de borda no cursor. Kanban usa a mesma família de superfície, com prioridade e status legíveis sem depender só da cor.
- **Botões:** variantes primária azul, secundária de superfície, contextual verde, destrutiva coral, ícone, carregando e desabilitada. Use verbo claro. A ação desabilitada precisa de motivo quando isso afeta o fluxo. O estado de carregamento evita novas ativações e não afirma sucesso.
- **Seletores e filtros:** seletor segmentado de ano, chips removíveis e menu suspenso de vidro; seleção visível por preenchimento, texto e contorno, inclusive no escuro. Filtros aplicados devem poder ser revisados e limpos.
- **Formulários:** rótulo acima do campo, ajuda abaixo, borda e foco perceptíveis. A página mostra texto, moeda com `R$`, campo validado, erro de CNPJ, leitura somente, busca com ícone, data, nota interna, slider e upload. Erros aparecem junto ao campo com mensagem específica; campos sincronizados identificam a fonte. Upload mostra formato, limite, seleção e progresso reais.
- **Badges e feedback:** pills para status fiscais e operacionais, badges numéricos e pontos de telemetria; preserve texto do estado. Skeleton usa faixa gradiente em vez de piscar. Gavetas e detalhes expansíveis mantêm cabeçalho e indicação de expansão.
- **Sobreposições:** menus, gavetas e modais são o plano mais elevado, com vidro mais opaco, sombra mais ampla e conteúdo em alto contraste. Garanta navegação por teclado, Escape e manejo de foco.

As páginas demonstrativas do ZIP são `tokens_typography_soft_premium/code.html`, `atoms_molecules_soft_premium/code.html`, `buttons_interactive_elements_soft_premium/code.html`, `form_controls_inputs_soft_premium/code.html` e `cards_containers_soft_premium/code.html`. Consulte-as no ZIP original quando uma variante específica precisar de inspeção visual; os exemplos contêm dados fictícios e não definem operações reais.
