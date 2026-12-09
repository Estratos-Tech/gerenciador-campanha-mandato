---
name: "Mandato Prime — Spatial UI"
description: "A high-fidelity Spatial UI SaaS design system featuring multi-plane frosted glass depth, clean geometric typography, and a sophisticated Royal Navy & Glacial Slate palette for parliamentary mandate and budget management."
---

## Overview

Mandato Prime is a high-fidelity SaaS platform for parliamentary mandate, campaign, and public budget management designed for legislative chiefs of staff, budget analysts, and political advisors. The interface translates complex fiscal and territorial operations into a **Spatial UI** experience—professional, calm, and optically layered.

Every view is organized across four distinct spatial planes over a subtle atmospheric canvas: a sandblasted frosted-glass shell container, translucent elevated cards with specular rim highlights, and crisp high-contrast typography. Light mode pairs **Glacial Slate** with **Mandato Royal Blue**, while dark mode transitions into **Deep Space Navy** with luminous **Ice Blue** accents.

## Colors

The palette uses **Mandato Royal Blue** (`#0A2A72` light / `#A6C5FF` dark) and **Deep Space Navy** (`#071E52` / `#070B16`) as the primary Spatial SaaS anchors, paired with **Emerald** (`#047857` / `#38D6A2`) for paid/settled execution (`Pago / Liquidado`), **Mandate Gold** (`#F59E0B` / `#FFD817`) for formalized allocations and highlights, and **Alert Coral** (`#DC2626` / `#FF7189`) for retentions. All foreground-background pairs are calibrated for APCA perceptual luminance and WCAG AA (>= 4.5:1) contrast.

- **Primary (Mandato Royal Blue):** Primary brand identity, active spatial navigation, gradient CTAs (`linear-gradient(125deg, #071E52, #0A2A72, #1D4ED8)`), and committed budget (`Empenhado`).
- **Secondary (Emerald):** Strictly reserved for settled/paid execution (`Pago / Liquidado`) and live sync status.
- **Tertiary (Mandate Gold):** Strictly reserved for formalized allocations, pending review states, and subtle telemetry highlights.
- **Error (Alert Coral):** Reserved for budget retentions, execution alerts, and destructive actions.

```yaml
colors:
  accent: "#0A2A72"
  accent-dark: "#A6C5FF"
  committed: "#0A2A72"
  paid: "#059669"
  formalized: "#F59E0B"
  light:
    primary: "#0A2A72"
    on-primary: "#FFFFFF"
    primary-container: "#E4EDFF"
    on-primary-container: "#0A2A72"
    secondary: "#047857"
    on-secondary: "#FFFFFF"
    secondary-container: "#D1FAE5"
    on-secondary-container: "#064E3B"
    tertiary: "#F59E0B"
    on-tertiary: "#09162E"
    tertiary-container: "#FEF3C7"
    on-tertiary-container: "#78350F"
    error: "#DC2626"
    on-error: "#FFFFFF"
    error-container: "#FEE2E2"
    on-error-container: "#7F1D1D"
    background: "#EDF3F8"
    on-background: "#0B1529"
    surface: "#FFFFFF"
    on-surface: "#0B1529"
    surface-variant: "#EEF3FB"
    on-surface-variant: "#3E4E6C"
    outline: "#5A6B89"
    outline-variant: "#DCE4F3"
  dark:
    primary: "#A6C5FF"
    on-primary: "#09162E"
    primary-container: "#1E355B"
    on-primary-container: "#E4EEFF"
    secondary: "#38D6A2"
    on-secondary: "#042B1E"
    secondary-container: "#0D3B2E"
    on-secondary-container: "#A7F3D0"
    tertiary: "#FFD817"
    on-tertiary: "#09162E"
    tertiary-container: "#524100"
    on-tertiary-container: "#FEF3C7"
    error: "#FF7189"
    on-error: "#450A0A"
    error-container: "#7F1D1D"
    on-error-container: "#FECACA"
    background: "#070B16"
    on-background: "#F3F6FF"
    surface: "#0D172B"
    on-surface: "#F3F6FF"
    surface-variant: "#15233D"
    on-surface-variant: "#AEBBD3"
    outline: "#5B7399"
    outline-variant: "#253451"
```

## Typography

A dual-sans + monospace hierarchy engineered for both executive clarity and dense financial tables:
- **Headlines (`Plus Jakarta Sans`):** Semi-Bold and Bold weights with `-0.02em` letter-spacing for crisp, architectural headings.
- **Data & UI (`Inter`):** High x-height sans-serif with `tabular-nums` (`font-variant-numeric: tabular-nums`) enabled on all financial figures, percentages, and table columns so numbers align vertically without jitter.
- **Monospace (`Source Code Pro`):** Used for amendment IDs, CNPJ tax numbers, SIOP/Transferegov codes, and API telemetry latencies.

```yaml
typography:
  display-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.72px
  display-lg-mobile:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.56px
  headline-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 30px
    letterSpacing: -0.48px
  headline-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.36px
  title-md:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: -0.15px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 21px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 19px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  label-sm:
    fontFamily: "Inter"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.4px
  mono-sm:
    fontFamily: "Source Code Pro"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
```

## Layout & Spacing

Desktop-first fluid workspace optimized for `1280px` to `1920px` monitors, built on a strict `4px` / `8px` spatial rhythm. Persistent navigation uses a `64px` top bar and a collapsible left sidebar (`240px` expanded, `64px` collapsed). Data canvases sit over subtle `48px` technical gridlines (`1px` at `2%` opacity) and `1.5%` monochromatic micro-grain.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 24px
```

## Elevation & Depth

All elevation follows a Spatial UI four-plane optical hierarchy illuminated from a single top-left virtual light source, using chromatic `#0A2A72` shadow tinting (never pure `#000000`) and specular top-edge refraction:

- **Plane 0 — Atmospheric Canvas:** Glacial Slate (`#EDF3F8` light) or Deep Space Navy (`#070B16` dark) with soft ambient blue radial light fields and `48px` technical gridlines.
- **Plane 1 — Frosted Spatial Shell (`.frosted-screen-container`):** Sandblasted translucent container (`backdrop-filter: blur(22px) saturate(135%)`) with `22px` corners, `1px` specular rim border (`rgba(255, 255, 255, 0.78)` light / `rgba(166, 197, 255, 0.16)` dark), and `12px` outer breathing margin.
- **Plane 2 — Elevated Glass Cards & Sidebars:** Translucent `75%` surface opacity with `backdrop-filter: blur(20px)`, `inset 0 1px 0` top-edge glass bevel, and three-layer chromatic soft shadows (`0 1px 2px`, `0 8px 20px`, `0 22px 42px` tinted with `rgba(10, 42, 114, ...)`).
- **Plane 3 — Floating Overlays & Gradient CTAs:** Sticky frosted toolbars, modal dialogs, and `linear-gradient(125deg, #071E52, #0A2A72, #1D4ED8)` primary action pills.
- **Cursor-Aware Specular Sheen:** Key interactive cards track pointer coordinates to render a subtle radial border highlight.

## Shapes

Spatial UI molded radii with smooth corner transitions:
- `sm` (`6px`): Checkboxes, compact badges, table row highlights.
- `DEFAULT` (`10px`): Inputs, buttons, dropdown items, filter chips.
- `md` (`14px`): Nested panels, Kanban cards, secondary containers.
- `lg` (`18px`): Primary KPI cards, modal dialogs, drawer panels.
- `full` (`9999px`): Status pills, pulsing telemetry dots, avatars.

```yaml
rounded:
  sm: 6px
  DEFAULT: 10px
  md: 14px
  lg: 18px
  full: 9999px
```

## Motion & Micro-interaction

Physics-inspired motion with energetic acceleration and long magnetic friction damping (`cubic-bezier(0.16, 1, 0.3, 1)`).
- **Micro-interactions (hover, toggle, focus):** `120ms`
- **Menus & dropdowns:** `200ms`
- **Modals, drawers & Kanban drag:** `280ms` with `scale(1.02)` lift on drag.
- **Staggered data entry:** `35ms` incremental delay per table row or card.
- **Skeleton shimmers:** Masked linear gradient sweep using `cubic-bezier(0.16, 1, 0.3, 1)` rather than linear pulsing.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: cubic-bezier(0.16, 1, 0.3, 1)
  menu-open:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.16, 1, 0.3, 1)
  surface-enter:
    duration: 280ms
    delay: 0ms
    timingFunction: cubic-bezier(0.16, 1, 0.3, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

All UI copy is in crisp, objective **Portuguese (`pt-BR`)** tailored to parliamentary and fiscal operations:
- **Tone:** Professional, analytical, and calm. Avoid marketing fluff or vague labels.
- **Capitalisation:** Sentence case for headings, labels, and buttons; uppercase tracking (`0.04em`) only for compact `11px` KPI eyebrows.
- **Button Labels:** Action-oriented verb phrases (`Exportar PDF`, `Atualizar`, `Aplicar filtros`).
- **Financial & Numeric Formatting:** Always apply `tabular-nums`, explicit `R$` currency formatting, and clear distinction between official synced data (SIOP / Transferegov / FNS) and manual staff notes.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Skeleton** → `@components/skeleton.html` — `skeleton-text`, `skeleton-card`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
