# Diretrizes de design — Mandato Prime

Estas regras orientam os componentes do Mandato Prime nos temas claro e azul escuro, em desktop e dispositivos móveis. Devem ser preservadas ao criar ou alterar suas telas.

## Consolidação Stitch em TEST

Por solicitação do usuário, a aplicação consolidada a partir do pacote Stitch adota integralmente seu design system. Os HTMLs, cinco catálogos visuais e `mandato_prime_design_system.md` definem a apresentação, incluindo fontes, cores, iconografia, componentes, dimensões, superfícies, estados, movimento e temas. A cópia versionada e os links diretos por tela estão no [índice local das referências Stitch](docs/references/stitch/README.md). As páginas adicionais do sistema devem receber a mesma apresentação. O escopo e as etapas estão no [planejamento da consolidação](docs/specs/mandato-prime-stitch-test-inventory.md#adoção-integral-do-design-system-do-zip).

As diretrizes de Console abaixo documentam a base das telas anteriores. Para a consolidação Stitch, a referência visual vigente é o ZIP. Centralizar seus tokens e componentes na biblioteca da consolidação e aplicar a eles os contratos locais e os requisitos de acessibilidade.

## Fonte dos tokens

- [tokens.css](components/prime/tokens.css) é a fonte da paleta azul, dos raios compartilhados e dos tokens semânticos usados pelos templates do Mandato Prime. O tema da tela é selecionado por `data-mp-theme="light|dark"`.
- [console.css](components/prime/console.css), usado por [ConsoleTemplate](components/prime/console-template.tsx), define o padrão visual para novas telas Mandato Prime e para refatorações visuais futuras: superfícies, controles, formulários, tipografia, espaçamento e estados.
- [mandate-soft-premium.css](app/mandate-soft-premium.css) e estilos específicos de telas anteriores permanecem como legado em uso durante a migração. Eles não são o padrão para telas novas; mantenha-os enquanto houver consumidores e não crie novas dependências neles.
- Telas novas devem usar `ConsoleTemplate` quando precisarem do shell de navegação, tema e contexto. Conteúdo incorporado a um shell existente deve reutilizar os componentes e classes do Console, como `mp-console-surface`, `mp-console-panel`, `mp-console-primary` e `mp-console-secondary`.
- Toda tela nova ou refatorada deve consumir os tokens semânticos. Valores locais ficam restritos a detalhes de composição sem equivalente no sistema; não crie paletas, raios, sombras ou escalas tipográficas paralelas.

## Migração visual

- O Console de `/administracao-plataforma` é a referência para a aparência padrão do produto nos temas claro e escuro.
- A migração é progressiva. Preserve o comportamento e as folhas de estilo das telas legadas até que cada consumidor seja migrado e verificado.
- Remova um estilo legado somente depois de confirmar que não há importações, seletores consumidos ou rotas ativas que dependam dele. Não apague uma folha compartilhada apenas por ela deixar de ser o padrão.
- Componentes novos devem preferir os padrões compartilhados do Console. Uma exceção visual precisa resolver uma necessidade real da tela e continuar usando os tokens semânticos.

## Navegação

A barra superior seleciona o módulo e o menu lateral apresenta suas páginas disponíveis. A URL mantém ambas as seleções. O catálogo e as regras de permissão, responsividade e disponibilidade ficam em [Navegação por módulos](docs/frontend-navigation.md).

## Tipografia

A tipografia deve reduzir o atrito entre o olho e o significado. Priorizar leitura e compreensão em cada escolha.

- Preferir baixo ou médio contraste de traços, altura-x generosa e formas distinguíveis para `I`, `l` e `1`. Conferir a fonte no tamanho efetivamente usado.
- Usar no máximo duas famílias; uma família bem resolvida pode atender toda a interface. Preservar a Manrope no Console e avaliar alternativas apenas quando houver um problema concreto de leitura.
- Manter uma escala consistente em tokens, permitindo ajustes ópticos para tabelas, rótulos e telas pequenas. Combinar tamanho e peso na hierarquia; negrito não compensa texto pequeno demais.
- No Console, usar 16 px para conteúdo principal, campos e valores; 14 px para textos auxiliares, rótulos e legendas. Reservar 12–13 px a informações pontuais de baixa densidade, sem reduzir instruções ou dados importantes para fazê-los caber.
- Usar entrelinha de aproximadamente 1,4–1,6 no corpo e 1,1–1,3 em títulos grandes. Ajustar conforme a família e a densidade do texto; serifas não determinam uma regra automática.
- Aplicar tracking negativo com moderação, especialmente abaixo de 40 px. Maiúsculas devem ter espaçamento positivo e ficar restritas a rótulos curtos.
- Usar 45–75 caracteres por linha como referência para parágrafos, sem impor essa medida a campos, tabelas ou cards curtos. Preferir alinhamento à esquerda em português; evitar justificação e parágrafos centralizados.
- Preferir tons de texto e superfície confortáveis, sem proibir preto e branco puros. Garantir contraste mínimo de 4,5:1 para texto comum, inclusive secundário, legendas e placeholders. A exceção de 3:1 vale para texto grande (24 px regular ou aproximadamente 18,7 px em negrito), conforme a [WCAG 2.2](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html). Em superfícies translúcidas e gradientes, considerar o fundo composto real.
- Usar aspas tipográficas e travessões quando apropriado à redação, preservando valores técnicos copiáveis. Evitar palavras isoladas na última linha com ajustes de largura e quebra equilibrada, sem inserir quebras rígidas em texto responsivo.
- Usar números tabulares em dados comparáveis, revisões, datas, paginação e campos numéricos; manter números proporcionais em texto corrido.
- Adaptar colunas e quebras à tipografia, preservar zoom e rolagem interna dos modais e evitar transbordamento horizontal. Não diminuir a fonte para esconder um problema de layout.

## Cores semânticas nos textos

- Usar verde para confirmação de evidência, âmbar para atenção/pendência ou cobertura parcial, vermelho para conflito/erro, azul para informação publicada e ações informativas, roxo para simulação e tom neutro legível para indisponibilidade ou contexto secundário.
- Manter rótulos explícitos junto às cores: cor não pode ser a única indicação do estado. Em cores forçadas, preservar texto e cores do sistema.
- Não atribuir sucesso ou fracasso financeiro pela magnitude do valor, pelo sinal de um ajuste ou pela posição em um ranking. Confirmação de pagamento publicado não equivale a confirmação de crédito em conta. Simulação nunca recebe a mesma indicação de confirmação de um dado publicado.
- Centralizar a paleta por tema nos tokens `--mp-text-*` e reutilizar [SemanticText](components/prime/semantic-text.tsx). Aplicar o significado à informação de estado, preservando hierarquia e leitura dos valores.
- Garantir contraste mínimo de 4,5:1 também sobre os fundos compostos de vidro e gradientes; não reduzir opacidade para representar ausência de dados.

## Seleção e foco

- A indicação de seleção deve produzir um brilho suave que emana da própria borda do elemento selecionado, acompanhando seu formato e raio.
- Não criar uma segunda borda de contraste forte, um anel afastado ou um espaço entre o controle e sua indicação. O brilho deve ser difuso, sem expansão sólida da sombra (`spread: 0`) e sem deslocamento.
- O foco por teclado deve permanecer claramente identificável. Usar a borda existente e o brilho semântico de foco; links também podem receber sublinhado.
- Em modo de cores forçadas, preservar a indicação acessível do sistema junto à borda, com `outline-offset: 0`.
- Usar os tokens compartilhados `--mp-focus-border`, `--mp-focus-glow` e `--mp-selection-glow`, com os valores específicos de cada tema definidos em [tokens.css](components/prime/tokens.css). Evitar valores locais que produzam indicações inconsistentes.

## Seletor de tema

- A elipse de seleção deve deslizar horizontalmente até a opção escolhida, tanto para a esquerda quanto para a direita.
- Manter um único indicador visível durante toda a transição. Não desmontar, ocultar, fazer desaparecer ou substituir a elipse ao trocar de tema.
- Alinhar posição e dimensões à opção selecionada, inclusive após mudanças de largura ou tamanho da tela.
- Usar duração e curva dos tokens de movimento compartilhados. Respeitar `prefers-reduced-motion`, posicionando o indicador diretamente no destino quando a redução de movimento estiver ativa.
- Manter o estado acessível das opções com `aria-pressed` e suporte ao teclado.

## Modais

- Abrir o modal no centro da área visível, horizontal e verticalmente, em desktop e dispositivos móveis. Limitar sua altura e permitir rolagem interna quando necessário.
- Ao fechar, manter conteúdo, campos, resultado e dimensões durante toda a animação de saída. O conteúdo não deve desaparecer nem provocar redução de altura antes de o modal sair.
- Limpar o estado de apresentação após a conclusão do fechamento. Invalidar operações pendentes ao iniciar o fechamento para impedir que respostas tardias alterem a apresentação durante a saída ou reabram o modal.
- Preservar o gerenciamento de foco e a navegação por teclado fornecidos pelo componente de diálogo.

## Movimento

### Easing

- Nunca usar easing linear para movimento de elementos; reservá-lo para loaders e barras de progresso.
- Usar ease-out (rápido → lento) para elementos entrando na tela.
- Usar ease-in (lento → rápido) para elementos saindo da tela.
- Usar ease-in-out para movimentos que começam e terminam na própria tela, como o deslizamento do seletor de tema.

### Massa e inércia

- Elementos pesados, como modais grandes e painéis, devem se mover com mais resistência e lentidão.
- Elementos leves, como ícones e toggles pequenos, devem reagir quase instantaneamente.
- Em gestos de arrastar e soltar, a velocidade do gesto deve influenciar a animação de assentamento, como um objeto que desliza até parar por atrito.

### Springs

- Preferir física de mola, com tensão e fricção, a durações fixas em elementos arrastáveis, bottom sheets e feedback de toque ou gesto.
- Usar springs também para pequenos saltos de confirmação, como um botão que pulsa ao ser pressionado.

### Overshoot e bounce

- Aplicar leve overshoot em elementos que chegam a um destino, como notificações e cards que expandem, simulando a correção natural de uma mola.
- Usar com moderação: overshoot excessivo prejudica a agilidade e a sobriedade da interface.

### Continuidade espacial

- Elementos devem parecer se transformar uns nos outros, sem sumir e reaparecer abruptamente.
- Preservar o modelo mental do usuário sobre a localização dos elementos e para onde eles foram.
- Manter essa continuidade durante mudanças de estado, incluindo o movimento da elipse de tema e a saída dos modais.

### Origem e destino

- Elementos devem entrar e sair na direção que faz sentido espacialmente.
- Menus devem partir da borda onde ficam ancorados.
- Modais devem crescer a partir do elemento que os disparou, mantendo a posição final centralizada definida neste documento. A origem visual da transformação não deve deslocar o destino final.

### Duração proporcional

- A duração deve aumentar com a distância percorrida ou a mudança de escala, mas não de forma linear.
- Usar estas faixas como referência para animações com duração definida:

| Movimento | Duração |
| --- | --- |
| Microinterações, como hover e toggle | 100–200 ms |
| Transições de elementos, como menu e modal | 200–400 ms |
| Transições de tela inteira | 300–500 ms |

- Evitar movimentos acima de 500 ms, salvo quando forem decorativos e intencionais.
- Ajustar tensão e fricção das springs à massa percebida e à agilidade esperada da interação.

### Redução de movimento

Respeitar `prefers-reduced-motion` em todas as regras acima: remover deslocamentos, saltos, overshoot e bounce não essenciais, preservando o estado final, o feedback acessível e a compreensão da interação.

## Componentes e verificação

Aplicar estas regras nos componentes compartilhados para manter o comportamento consistente entre telas. As referências atuais são [ThemeSwitch](components/prime/auth-template.tsx), [estilos do seletor](components/prime/auth.css), [estilos de foco](components/prime/focus.css), [estilos do Console](components/prime/console.css) e [ciclo dos modais do Console](app/platform/console-superadmin.tsx).

A verificação automatizada deve cobrir o deslizamento nos dois sentidos, a continuidade visual do indicador, o brilho junto à borda, o foco por teclado, a redução de movimento, a centralização e a estabilidade do conteúdo durante o fechamento dos modais. Executar os grupos pertinentes do [runner de interface](tests/mandato-ui/README.md):

```bash
node tests/mandato-ui.browser.mjs --group=theme-switch
node tests/mandato-ui.browser.mjs --group=modal-close
node tests/mandato-ui.browser.mjs --group=motion
```

Os cenários usam fixtures sintéticas; não comprovam entrega real de e-mail nem integração com os serviços de produção.

As regras de movimento são compartilhadas em [motion.css](components/prime/motion.css) e a resposta de mola dos controles é calculada em [motion.ts](components/prime/motion.ts). Os modais do Console usam a origem do disparador e duração proporcional à distância; não há elementos arrastáveis ou bottom sheets nessas telas.
