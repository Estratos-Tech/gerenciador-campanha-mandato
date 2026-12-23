---
name: mandato-prime-buttons
description: "Criar, revisar e migrar botões do Mandato Prime para as primitivas Spatial UI baseadas no Stitch, preservando semântica, acessibilidade, estados e tema claro/escuro."
---

# Mandato Prime Buttons

Use esta skill ao criar ou alterar botões, links com aparência de botão, filtros selecionáveis, abas, ações somente com ícone ou estados de carregamento no frontend do Mandato Prime. Não aplique esta skill a outros produtos.

## Fonte visual e implementação

- Leia `DESIGN.md` e, quando a decisão visual for relevante, `frontend/src/design-system/Spatial.tsx`, `frontend/src/design-system/SpatialButtons.tsx` e `frontend/src/design-system/components.css`.
- O Stitch DESIGN_V2 é a autoridade visual. Código, contratos, permissões e acessibilidade continuam sendo a autoridade funcional.
- Importe componentes de `@/design-system`; não copie classes de botões para uma tela nova.
- Reutilize tokens e primitivas existentes antes de criar uma variante.

## Primitivas canônicas

- `SpatialButton`: ação sem navegação. Variantes `primary`, `secondary`, `outline`, `ghost` e `destructive`; tamanhos `sm`, `md`, `lg` e `icon`.
- `SpatialIconButton`: ação somente com ícone. Exige `aria-label` ou `label` descritivo.
- `SpatialLinkButton`: navegação interna com aparência de botão; preserve a semântica de `next/link`.
- `SpatialToggleButton`: filtros, modos de visualização e seleção binária; use `pressed` e `onPressedChange`.
- `SpatialSegmented`: seleção exclusiva entre opções relacionadas.
- `SpatialChip`: filtro ou valor removível; o botão de remoção precisa de `removeLabel`.

Exemplos:

```tsx
<SpatialButton variant="primary" icon={<Save />} loading={busy} loadingText="Salvando…">
  Salvar estratégia
</SpatialButton>

<SpatialIconButton aria-label="Fechar modal" icon={<X />} variant="ghost" />

<SpatialLinkButton href="/eventos" variant="outline">
  Ver eventos
</SpatialLinkButton>
```

## Regras de decisão

1. Use `button` para mutação, abertura, seleção ou atualização; use `SpatialLinkButton` para mudança de URL.
2. Reserve `primary` para a ação dominante da região. Use `secondary` para ações operacionais positivas, `outline` para alternativas, `ghost` para ações discretas e `destructive` para remoção/revogação.
3. Mantenha `type="button"` como padrão fora de submissão. Para formulários, declare `type="submit"` explicitamente.
4. Texto de ação deve ser um verbo objetivo em pt-BR. Botão somente com ícone exige nome acessível.
5. `loading` bloqueia nova ativação, anuncia `aria-busy` e não deve afirmar sucesso. `disabled` deve preservar o motivo no contexto quando a indisponibilidade não for óbvia.
6. Estados selecionados precisam de `aria-pressed` ou semântica equivalente e não podem depender somente de cor.
7. O gradiente azul deve ser o mesmo da primária Stitch nos controles azuis preenchidos. No tema escuro, use texto claro com contraste suficiente sobre o gradiente.

## Migração de telas existentes

Ao encontrar classes locais como `button`, `primaryButton`, `secondaryButton`, `profileButton`, `operationButton` ou `compactButton`, substitua-as pela primitiva canônica quando o comportamento for equivalente. Preserve callbacks, permissões, prefetch, loading, confirmação e rotas. Não altere a lógica de domínio para resolver apenas aparência.

## Verificação mínima

- Confira foco visível, teclado, nome acessível, `disabled`, `loading`, hover/active e preferência por movimento reduzido.
- Confira tema claro e escuro, largura móvel e texto longo.
- Para navegação, confirme que o elemento continua sendo link; para formulários, confirme o tipo do botão.
- Execute `npm --prefix frontend run lint` e `npm --prefix frontend run build` quando houver alteração de código.
