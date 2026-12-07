# Plano de Implementação & Roteiro de Criação — Mandato Prime

**Guia Passo a Passo para Desenvolvimento Frontend & Engenharia do Sistema**
_Baseado no Caderno Técnico (14 Fichas Funcionais), Design System Canônico (`DESIGN_SYSTEM_1`) e Telas Aprovadas._

---

## 1. Visão Geral da Arquitetura & Stack Tecnológica

| Camada                    | Tecnologia Selecionada                            | Papel no Projeto                                                               |
| :------------------------ | :------------------------------------------------ | :----------------------------------------------------------------------------- |
| **Framework Base**        | React 18+ / Next.js ou Vite + TypeScript          | Renderização de componentes tipados e SPA de alta performance                  |
| **Estilização**           | Tailwind CSS v3.4+ / v4.0 com tokens customizados | Aplicação de utilitários, gradientes e regras do Design System                 |
| **Ícones**                | Lucide React                                      | Conjunto consistente de ícones vetoriais funcionais                            |
| **Visualização de Dados** | Recharts ou Chart.js                              | Funil orçamentário, gráficos de linha temporal, rosquinhas e barras            |
| **Gestão de Estado**      | TanStack Query (React Query) + Zustand            | Cache de requisições de APIs oficiais (SIOP, Transferegov, FNS) e estado local |
| **Superfície & Efeitos**  | CSS Nativo (Layered Shadows, Backdrop Filter)     | Luz, sombra e texturas premium soft UI                                         |

---

## 2. Passo a Passo de Implementação (Roadmap em 7 Fases)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ FASE 1: Fundação & Design Tokens (Setup do Tailwind e Variáveis CSS)         │
├─────────────────────────────────────────────────────────────────────────────┤
│ FASE 2: Shell Global (Top Navigation Bar + Sidebar Persistente / Mini-Menu) │
├─────────────────────────────────────────────────────────────────────────────┤
│ FASE 3: Átomos & Moléculas Canônicas (Botões, Badges, Inputs, Skeletons)    │
├─────────────────────────────────────────────────────────────────────────────┤
│ FASE 4: Dashboard Executivo (/emendas — KPIs Mestres, Benchmark e Analytics)│
├─────────────────────────────────────────────────────────────────────────────┤
│ FASE 5: Módulo de Consulta de Emendas (/emendas/consulta — Filtros & Tabela)│
├─────────────────────────────────────────────────────────────────────────────┤
│ FASE 6: Acompanhamento Operacional (/emendas/acompanhamento — Kanban Board) │
├─────────────────────────────────────────────────────────────────────────────┤
│ FASE 7: Inteligência & Widgets (AI Mandato Coach Flutuante + Telemetria)    │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

### FASE 1 — Fundação, Variáveis CSS e Design Tokens

1. **Configuração da Paleta Semântica e Cores Oficiais:**
   - **Superfície:** `#f8f9fc` (Background global suave)
   - **Cards / Containers:** `#ffffff` com borda sutil `rgba(15, 23, 42, 0.08)`
   - **Empenhado:** Azul Institucional (`#2563eb` / `oklch blue-600`)
   - **Pago / Repasse:** Verde Esmeralda (`#10b981` / `oklch emerald-600`)
   - **Indicações / Cota Formalizada:** Âmbar (`#f59e0b` / `oklch amber-500`)
   - **Retenções / Impedimentos:** Coral / Vermelho Alerta (`#ef4444` / `oklch red-500`)
   - **Texto e Títulos:** Slate escuro (`#0f172a` / `#1e293b`)

2. **Tipografia e Numerais Tabulares:**
   - Fonte primária: `Inter` ou `Manrope`.
   - Adicionar utilitário de números tabulares: `font-variant-numeric: tabular-nums;` para manter colunas e valores alinhados sem deslocamento visual.

3. **Fórmula de Sombras em Camadas (Layered Shadows):**

   ```css
   .shadow-soft-premium {
     box-shadow:
       0 1px 2px rgba(15, 23, 42, 0.08),
       /* Camada 1: Contato / Oclusão */ 0 6px 12px -2px rgba(15, 23, 42, 0.05),
       /* Camada 2: Volume / Corpo */ 0 20px 38px -4px rgba(15, 23, 42, 0.035); /* Camada 3: Atmosfera / Dispersão */
   }
   ```

4. **Textura do Fundo:**
   - Malha técnica sutil (gridlines) de 48px com linhas de `1px` a `rgba(15, 23, 42, 0.02)`.
   - Ruído microscópico procedural (_micro-grain_) a 1.5% de opacidade.

---

### FASE 2 — App Shell & Navegação Global

1. **Top Navbar Global:**
   - Logotipo oficial do Mandato Prime à esquerda.
   - 4 Macroáreas do Gabinete (conforme Ficha 01):
     1. `Gestão do Gabinete`
     2. `Legislativo`
     3. `Orçamento` (Ativo padrão)
     4. `Atuação Política`
   - Seletor de Ano/Exercício (`2024`, `2025`, `2026`).
   - Botões de ação rápida: `Exportar PDF`, `Atualizar Retrato` e Badge de Notificações.
   - Identificação do parlamentar / gabinete logado.

2. **Sidebar Lateral Persistente:**
   - **Submenu Orçamento & Emendas:**
     - `Dashboard Executivo` (Rota `/emendas`)
     - `Posição na Câmara`
     - `Consulta & Filtros` (Rota `/emendas/consulta`)
     - `Acompanhamento (Kanban)` (Rota `/emendas/acompanhamento`)
     - `Beneficiários & Entidades`
     - `Empenhos & Ordens`
     - `Registros Manuais`
     - `Alertas de Execução` (com contador em badge)
   - Suporte ao modo **Expandido (240px)** e modo **Colapsado / Mini-Sidebar (64px)** com sticky scroll.

---

### FASE 3 — Biblioteca de Componentes Reutilizáveis (Átomos & Moléculas)

1. **Botões de Ação:**
   - Primário: Sólido com preenchimento institucional (`bg-blue-600` ou `bg-slate-900`).
   - Secundário / Outline: Fundo branco translúcido com borda suave.
   - Pílulas de filtro e seletores de exercício.
2. **Badges de Status:**
   - Pílula com ponto luminoso pulsante (ex: `Conectado`, `Em análise`, `Empenhado publicado`).
3. **Cards Base:**
   - Superfície de raio `rounded-2xl` (16–20px) com borda atômica interna reflexiva de `1px` (`border-slate-200/60`).
4. **Skeletons & Loading States:**
   - Efeito Shimmer Sweep horizontal suave (varredura esquerda ➔ direita) sem saltos de layout (_Cumulative Layout Shift_).

---

### FASE 4 — Dashboard Executivo (`/emendas`)

1. **Seção 1: Indicador de Posição na Câmara & Cenário Preditivo:**
   - Métricas: Classificação (`480º de 511`), Cota Paga (`34,6%`), Média da Casa (`68,5%`), Média da Bancada (`53,7%`).
   - Card Preditivo: Destaque de empenho aguardando liquidação (`R$ 20.910.050,81`) e projeção de salto para o **116º lugar geral**.
2. **Seção 2: Quatro Cards Mestres de Orçamento:**
   - Card 1: `DOTAÇÃO ATUAL (LOA)` — R$ 37.840.000,00 (28 emendas individuais).
   - Card 2: `INDICAÇÕES` — R$ 35.120.000,00 (92,8% formalizadas).
   - Card 3: `EMPENHADO` — R$ 29.450.000,00 (Azul institucional).
   - Card 4: `PAGO / LIQUIDADO` — R$ 18.230.000,00 (Verde esmeralda).
3. **Seção 3: Inteligência Visual Orçamentária & Analytics:**
   - Barra de filtros por Ministério/Eixo.
   - **Gráfico 1 — Funil Orçamentário:** Conversão escalonada (Autorizado ➔ Indicações ➔ Empenho ➔ Pago) com destaque para retenção crítica.
   - **Gráfico 2 — Ritmo de Execução Temporal (2026):** Linha acumulada comparando Mandato vs. Bancada vs. Câmara.
   - **Gráfico 3 — Rosquinha de Distribuição Ministerial:** Divisão percentual (Saúde, Cidades, Educação, Agricultura).
   - **Gráfico 4 — Execução Territorial:** Barras horizontais tricolores por município (Pago, Empenhado, Análise).

---

### FASE 5 — Módulo de Consulta de Emendas (`/emendas/consulta`)

1. **Barra de Busca Textual e Filtros Compactos:**
   - Input de pesquisa por número da emenda, programa, proponente ou beneficiário.
   - Gaveta retrátil `Filtros Selecionados` com chips removíveis (Anos, Tipos RP6/RP8, Ministérios, Municípios, Situações).
2. **Tabela Estruturada de 8 Colunas:**
   - Colunas: `Proposta`, `Tipo`, `Proponente / Beneficiário`, `CNPJ`, `Situação`, `Valor Indicado`, `Valor Cadastrado`, `Empenhado / Ordem Bancária`.
   - Cards expansíveis com detalhes da fonte de dados (SIOP / FNS / Transferegov).

---

### FASE 6 — Acompanhamento de Emendas em Kanban (`/emendas/acompanhamento`)

1. **Quadro de 4 Colunas Operacionais:**
   - Coluna 1: `Para revisar` (Na fila do gabinete).
   - Coluna 2: `Em revisão` (Análise em andamento).
   - Coluna 3: `Aguardando retorno` (Pendência de prefeitura ou ministério).
   - Coluna 4: `Revisada` (Concluída internamente).
2. **Card de Emenda no Kanban:**
   - Identificador da emenda com link externo.
   - Tag de prioridade e notas de planejamento anexadas.
   - Status oficial publicado vs. anotações internas da equipe.

---

### FASE 7 — Assistente AI Flutuante & Telemetria das Fontes

1. **Widget Flutuante "AI Mandato Coach":**
   - Posição fixa no canto inferior direito (`fixed bottom-6 right-6`).
   - Botão colapsado com badge de alertas pendentes.
   - Janela expandida com feed de prioridades do dia, insights de liquidação e campo de prompt com envio rápido.
2. **Rodapé de Saúde das Fontes Oficiais:**
   - Indicadores de status em tempo real com luz verde pulsante:
     - _Portal da Transparência_ (Latência em ms)
     - _SIOP (Orçamento)_ (Status de autenticação via certificado A1)
     - _Transferegov / Parcerias_ (Contador de propostas sincronizadas)
     - _FNS (Saúde Direta)_ (Retorno ativo 100%)

---

## 3. Checklist de Critérios de Qualidade & Entrega

- [ ] **Fidelidade Cromática:** Empenhado estritamente em Azul e Pago em Verde em todas as telas.
- [ ] **Alinhamento Numérico:** Todos os valores financeiros formatados com `tabular-nums`.
- [ ] **Iluminação Consistente:** Sombras no eixo Y positivo com proporção `Blur >= 3x Y`.
- [ ] **Responsividade Desktop:** Layout otimizado para monitores de 1280px a 1920px.
- [ ] **Separação de Dados:** Dados oficiais automáticos claramente distinguidos de anotações manuais.
