'use client';

import { useState } from 'react';
import { Bell, CalendarDays, Clock3, Download, ExternalLink, Landmark, ListChecks, Search, SlidersHorizontal, UserRoundPlus, X } from 'lucide-react';
import {
  SpatialActionGroup,
  SpatialBadge,
  SpatialButton,
  SpatialChip,
  SpatialDialog,
  SpatialDisclosure,
  SpatialEmptyState,
  SpatialFileUpload,
  SpatialIconButton,
  SpatialInput,
  SpatialKanbanCard,
  SpatialLinkButton,
  SpatialMetricCard,
  SpatialPanel,
  SpatialPredictionCard,
  SpatialSegmented,
  SpatialSkeleton,
  SpatialSlider,
  SpatialSwitch,
  SpatialTelemetry,
  SpatialTextarea,
  SpatialText,
  SpatialThemeSwitch,
} from '@/design-system';
import { useMandato } from '@/components/MandatoProvider';
import { SpatialMultiSelect, SpatialSelectField, type SpatialOption } from '@/components/ui/FormControls';

type ShowcaseScreen = 'overview' | 'atoms' | 'buttons' | 'forms' | 'modals' | 'cards';

const showcaseNavigation: Array<{ id: ShowcaseScreen; label: string; href: string }> = [
  { id: 'overview', label: 'Visão geral', href: '/biblioteca-componentes' },
  { id: 'atoms', label: 'Átomos & moléculas', href: '/biblioteca-componentes/atomos' },
  { id: 'buttons', label: 'Botões & interações', href: '/biblioteca-componentes/botoes' },
  { id: 'forms', label: 'Formulários & inputs', href: '/biblioteca-componentes/formularios' },
  { id: 'modals', label: 'Modais', href: '/biblioteca-componentes/modais' },
  { id: 'cards', label: 'Cards & containers', href: '/biblioteca-componentes/cards' },
];

function ShowcaseShell({ eyebrow, title, description, currentScreen, children }: { eyebrow: string; title: string; description: string; currentScreen: Exclude<ShowcaseScreen, 'overview'>; children: React.ReactNode }) {
  const { darkMode, toggleDarkMode } = useMandato();
  return (
    <main className="mp-showcase-page">
      <div className="mp-showcase-shell">
        <header className="mp-showcase-header">
          <div>
            <span className="text-label-sm uppercase text-light-primary dark:text-dark-primary">{eyebrow}</span>
            <h1 className="mt-1 font-headline text-headline-lg">{title}</h1>
            <p className="mt-1 max-w-4xl text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{description}</p>
          </div>
          <SpatialThemeSwitch dark={darkMode} onChange={value => { if (value !== darkMode) toggleDarkMode(); }} />
        </header>
        <nav className="mp-showcase-nav" aria-label="Biblioteca de componentes">
          {showcaseNavigation.map(item => {
            const active = item.id === currentScreen;
            return (
              <SpatialLinkButton
                key={item.id}
                href={item.href}
                variant={active ? 'primary' : 'outline'}
                size="sm"
                className="mp-showcase-nav-link"
                aria-current={active ? 'page' : undefined}
                data-active={active ? 'true' : 'false'}
              >
                {item.label}
              </SpatialLinkButton>
            );
          })}
        </nav>
        {children}
      </div>
    </main>
  );
}

type ModalDemoKind = 'timeline' | 'confirm' | 'form';

const modalDemoLabels: Record<ModalDemoKind, string> = {
  timeline: 'Consulta / linha do tempo',
  confirm: 'Confirmação',
  form: 'Formulário',
};

export function ModalShowcaseView() {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<ModalDemoKind>('timeline');
  const modalTitle = kind === 'timeline' ? 'Linha do tempo · emenda 202641200018' : kind === 'confirm' ? 'Revogar convite?' : 'Registrar observação';
  const modalDescription = kind === 'timeline' ? 'Eventos dados automaticamente à emenda inteira.' : kind === 'confirm' ? 'Esta ação altera o acesso, mas preserva o histórico.' : 'Dados manuais ficam separados das fontes oficiais.';

  return (
    <ShowcaseShell currentScreen="modals" eyebrow="Mandato Prime • Sobreposições" title="Modais — Spatial UI" description="Um shell visual para consulta, detalhe, confirmação e formulário, com vidro jateado, foco preservado e conteúdo rolável.">
      <ShowcaseSection number="01." title="Modal de consulta" detail="Base visual Stitch: cabeçalho compacto, filtros, timeline e rodapé">
        <SpatialPanel padding="lg" className="mp-showcase-card">
          <div className="mp-modal-showcase-backdrop">
            <div className="mp-modal-showcase-preview" aria-hidden="true">
              <div className="mp-modal-showcase-preview-header"><div><span className="mp-showcase-label">Linha do tempo</span><strong className="block">Emenda 202641200018</strong></div><span className="text-light-outline">×</span></div>
              <div className="mp-modal-showcase-preview-body">
                <SpatialActionGroup><SpatialBadge tone="primary">Todas</SpatialBadge><SpatialBadge tone="secondary">SIOP</SpatialBadge><SpatialBadge tone="tertiary">Execução</SpatialBadge></SpatialActionGroup>
                <div className="mp-modal-timeline-row"><span className="mp-modal-timeline-dot" /><div><strong>Ordem bancária emitida e paga</strong><p>Pagamento integral de RP6 confirmado.</p></div><span className="mp-modal-timeline-meta">18/05/2026</span></div>
                <div className="mp-modal-timeline-row"><span className="mp-modal-timeline-dot" data-tone="primary" /><div><strong>Nota de Empenho publicada</strong><p>Registro oficial disponível na fonte.</p></div><span className="mp-modal-timeline-meta">12/04/2026</span></div>
                <div className="mp-modal-timeline-row"><span className="mp-modal-timeline-dot" data-tone="tertiary" /><div><strong>Indicação orçamentária publicada</strong><p>Indicação registrada no SIOP.</p></div><span className="mp-modal-timeline-meta">05/02/2026</span></div>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3"><p>Prévia interativa do modal-base usado para detalhes e consultas extensas.</p><SpatialButton variant="primary" onClick={() => setOpen(true)}>Abrir modal de exemplo</SpatialButton></div>
        </SpatialPanel>
      </ShowcaseSection>

      <ShowcaseSection number="02." title="Modelos cobertos" detail="O mesmo shell muda apenas o conteúdo e o tamanho" tone="secondary">
        <SpatialPanel padding="lg" className="mp-showcase-card">
          <SpatialActionGroup>
            {(Object.keys(modalDemoLabels) as ModalDemoKind[]).map(value => <SpatialButton key={value} variant={kind === value ? 'primary' : 'outline'} size="sm" aria-pressed={kind === value} onClick={() => setKind(value)}>{modalDemoLabels[value]}</SpatialButton>)}
          </SpatialActionGroup>
          <p>Consulta, confirmação e formulário compartilham superfície, cabeçalho, fechamento por Escape, backdrop, rolagem e ação de rodapé.</p>
        </SpatialPanel>
      </ShowcaseSection>

      <SpatialDialog
        open={open}
        onClose={() => setOpen(false)}
        title={modalTitle}
        description={modalDescription}
        size={kind === 'timeline' ? 'lg' : 'md'}
        footer={<SpatialActionGroup><SpatialButton variant="outline" onClick={() => setOpen(false)}>Cancelar</SpatialButton><SpatialButton variant={kind === 'confirm' ? 'destructive' : 'primary'} onClick={() => setOpen(false)}>{kind === 'timeline' ? 'Fechar' : kind === 'confirm' ? 'Revogar acesso' : 'Salvar observação'}</SpatialButton></SpatialActionGroup>}
      >
        {kind === 'timeline' && <div className="grid gap-2"><SpatialActionGroup><SpatialChip tone="primary">Todas</SpatialChip><SpatialChip tone="secondary">SIOP</SpatialChip><SpatialChip tone="tertiary">Execução</SpatialChip></SpatialActionGroup>{['Ordem bancária emitida e paga', 'Nota de Empenho publicada', 'Indicação orçamentária publicada'].map((label, index) => <div className="mp-modal-timeline-row" key={label}><span className="mp-modal-timeline-dot" data-tone={index === 1 ? 'primary' : index === 2 ? 'tertiary' : undefined} /><div><strong>{label}</strong><p>Fonte oficial consultada; o estado permanece identificado conforme a cobertura disponível.</p></div><span className="mp-modal-timeline-meta">{['18/05/2026', '12/04/2026', '05/02/2026'][index]}</span></div>)}</div>}
        {kind === 'confirm' && <div className="grid gap-3"><SpatialBadge tone="error">Ação destrutiva</SpatialBadge><p>Revogar o convite impede o uso do link pendente. O histórico de auditoria permanece preservado.</p></div>}
        {kind === 'form' && <label className="grid gap-2 text-label-sm">Observação interna<textarea className="mp-field min-h-28" placeholder="Escreva uma observação do gabinete..." /></label>}
      </SpatialDialog>
    </ShowcaseShell>
  );
}

export function CardsShowcaseView() {
  return (
    <ShowcaseShell currentScreen="cards" eyebrow="Mandato Prime • Contenção & Elevação" title="Cards & Containers — Spatial UI" description="Sombras ópticas em 3 camadas, bordas chanfradas responsivas ao cursor, cards expansíveis de fontes oficiais e superfícies em vidro jateado.">
      <ShowcaseSection number="01." title="Cards Mestres de Orçamento" detail="Métrica principal, contexto e status semântico">
        <div className="mp-showcase-grid four">
          <SpatialMetricCard label="Dotação atual (LOA)" value="R$ 37.840.000,00" detail="28 emendas individuais" icon={<Landmark aria-hidden="true" />} />
          <SpatialMetricCard label="Indicações" value="R$ 35.120.000,00" detail="Formalizadas no SIOP" badge={<SpatialBadge tone="tertiary">92,8%</SpatialBadge>} />
          <SpatialMetricCard label="Empenhado" value="R$ 29.450.000,00" detail="Azul institucional" tone="secondary" badge={<SpatialBadge tone="secondary">77,8%</SpatialBadge>} />
          <SpatialMetricCard label="Pago / liquidado" value="R$ 18.230.000,00" detail="Verde esmeralda" tone="primary" badge={<SpatialBadge tone="primary">48,2%</SpatialBadge>} />
        </div>
      </ShowcaseSection>

      <ShowcaseSection number="02." title="Cards Preditivo, Kanban & Detalhes Expansíveis" detail="Decisão, registro operacional e dados sob demanda" tone="secondary">
        <div className="mp-showcase-grid three">
          <SpatialPredictionCard label="Posição na Câmara" title="Projeção para 116º Lugar Geral" badge={<SpatialBadge tone="primary">↗ +364 posições</SpatialBadge>} actions={<SpatialActionGroup align="end"><SpatialButton variant="outline" size="sm">Simular</SpatialButton><SpatialButton variant="primary" size="sm">Ver pendentes</SpatialButton></SpatialActionGroup>}>
            <p>Classificação atual: <strong>480º de 511</strong> (34,6% pago vs. 68,5% média da Casa). Liquidar <strong className="text-light-secondary">R$ 20.910.050,81</strong> destrava o salto.</p>
          </SpatialPredictionCard>
          <SpatialKanbanCard reference="RP6–2026–40820014" title="Equipamentos de Atenção Básica" status={<span className="text-light-secondary">● Empenhado (FNS)</span>} amount="R$ 1.450.000,00" priority="Urgente" note={<><strong>Nota do Gabinete:</strong> Plano de trabalho previsto para envio na sexta-feira.</>} />
          <SpatialDisclosure title={<><span className="mp-showcase-label">Detalhamento expansível</span><strong>Fontes SIOP & Transferegov</strong></>} defaultOpen>
            <dl className="mp-disclosure-list"><div><dt>Nota de Empenho SIOP</dt><dd>2026NE000412</dd></div><div><dt>Proposta Transferegov</dt><dd>049182/2026</dd></div><div><dt>Repasse FNS Direto</dt><dd>Ativo (100%)</dd></div></dl>
          </SpatialDisclosure>
        </div>
      </ShowcaseSection>

      <ShowcaseSection number="03." title="Containers em Vidro Jateado & AI Mandato Coach" detail="Contexto temporal e assistência acionável" tone="tertiary">
        <div className="mp-showcase-grid two">
          <SpatialPanel padding="lg" className="mp-history-card"><header><strong>◷ &nbsp; Gaveta de Histórico em Vidro Jateado (85% + Blur)</strong><span>Alta Elevação</span></header><div><p>Empenho publicado no Diário Oficial <code>10:14</code></p><p>Plano de trabalho validado pela prefeitura <code>Ontem</code></p></div></SpatialPanel>
          <SpatialPanel padding="lg" className="mp-assistant-card"><header><div><strong>✦ &nbsp; AI Mandato Coach</strong><span>3 prioridades de liquidação hoje</span></div><SpatialBadge tone="error">3</SpatialBadge></header><p>Priorize <strong>2 empenhos do FNS</strong> (R$ 4,2M) aguardando validação bancária municipal antes do fechamento de sexta-feira.</p><div className="mp-assistant-input"><span>Perguntar ao AI Mandato Coach…</span><SpatialButton variant="primary" size="icon" aria-label="Enviar pergunta">➤</SpatialButton></div></SpatialPanel>
        </div>
      </ShowcaseSection>
    </ShowcaseShell>
  );
}

function ShowcaseSection({ number, title, detail, tone = 'primary', children }: { number: string; title: string; detail: string; tone?: 'primary' | 'secondary' | 'tertiary'; children: React.ReactNode }) {
  return (
    <section className="mp-showcase-section">
      <div className="mp-showcase-section-title"><span data-tone={tone} /><h2>{number} {title}</h2><span>— {detail}</span></div>
      {children}
    </section>
  );
}

export function AtomsShowcaseView() {
  const [year, setYear] = useState<'2024' | '2025' | '2026'>('2026');
  return (
    <ShowcaseShell currentScreen="atoms" eyebrow="Mandato Prime • Design System" title="Visualização de Átomos & Moléculas" description="Física óptica Spatial UI: sombras em 3 camadas, bordas atômicas chanfradas, numerais tabulares e tokens sincronizados Claro / Escuro.">
      <ShowcaseSection number="01." title="Átomos" detail="Tipografia, Ações, Badges Fiscais, Inputs & Skeletons">
        <div className="mp-showcase-grid three">
          <SpatialPanel padding="lg" className="mp-showcase-card">
            <span className="mp-showcase-label">Tipografia & numerais tabulares</span>
            <strong className="mp-showcase-value">R$ 37,84M</strong>
            <SpatialText variant="title">Resumo Executivo</SpatialText>
            <p>Plus Jakarta Sans (-0.02em) combinada com Inter tabular-num para alinhamento numérico sem deslocamento.</p>
            <code>RP6–2026–40820014 • 42ms</code>
          </SpatialPanel>
          <SpatialPanel padding="lg" className="mp-showcase-card">
            <span className="mp-showcase-label">Botões & seletor de exercício</span>
            <SpatialActionGroup>
              <SpatialButton variant="primary" icon={<Download aria-hidden="true" />}>Exportar PDF</SpatialButton>
              <SpatialButton variant="secondary">Empenhar</SpatialButton>
              <SpatialButton variant="outline">Limpar</SpatialButton>
            </SpatialActionGroup>
            <hr />
            <div className="flex items-center gap-4 text-body-sm"><span>Exercício:</span><SpatialSegmented<'2024' | '2025' | '2026'> label="Exercício" value={year} onChange={setYear} options={[{ value: '2024', label: '2024' }, { value: '2025', label: '2025' }, { value: '2026', label: '2026' }]} /></div>
          </SpatialPanel>
          <SpatialPanel padding="lg" className="mp-showcase-card">
            <span className="mp-showcase-label">Badges fiscais & telemetria</span>
            <div className="flex flex-wrap gap-2"><SpatialBadge tone="primary">● Pago / Liquidado</SpatialBadge><SpatialBadge tone="secondary">● Empenhado</SpatialBadge><SpatialBadge tone="tertiary">● Formalizado</SpatialBadge><SpatialBadge tone="error">● Alerta Retenção</SpatialBadge></div>
            <hr /><p>Alertas de Execução: <SpatialBadge tone="error">7</SpatialBadge></p>
          </SpatialPanel>
        </div>
        <div className="mp-showcase-grid wide-row">
          <SpatialPanel padding="lg" className="mp-showcase-card form-row">
            <div><span className="mp-showcase-label">Busca & campos de formulário</span><label>Consultar emendas<SpatialInput icon={<Search aria-hidden="true" />} placeholder="Nº da emenda, programa ou município" /></label></div>
            <div><label>CNPJ do Beneficiário (Erro)<SpatialInput value="12.345.678/0001" readOnly aria-invalid="true" suffix={<span>!</span>} /><small className="text-light-error">Informe um CNPJ válido com 14 dígitos</small></label></div>
          </SpatialPanel>
          <SpatialPanel padding="lg" className="mp-showcase-card"><span className="mp-showcase-label">Skeleton shimmer (cubic-bezier)</span><SpatialSkeleton className="w-24" /><SpatialSkeleton className="w-44 h-7" /><SpatialSkeleton className="w-full h-3" /></SpatialPanel>
        </div>
      </ShowcaseSection>

      <ShowcaseSection number="02." title="Moléculas" detail="Cards de KPI com Luz no Cursor, Cenário Preditivo, Card Kanban & Telemetria" tone="secondary">
        <div className="mp-showcase-grid four">
          <SpatialMetricCard label="Dotação atual (LOA)" value="R$ 37.840.000,00" detail="28 emendas individuais" icon={<Landmark aria-hidden="true" />} />
          <SpatialMetricCard label="Indicações" value="R$ 35.120.000,00" detail="Formalizadas no SIOP" badge={<SpatialBadge tone="tertiary">92,8%</SpatialBadge>} />
          <SpatialMetricCard label="Empenhado" value="R$ 29.450.000,00" detail="Azul institucional" tone="secondary" badge={<SpatialBadge tone="secondary">77,8%</SpatialBadge>} />
          <SpatialMetricCard label="Pago / liquidado" value="R$ 18.230.000,00" detail="Verde esmeralda" tone="primary" badge={<SpatialBadge tone="primary">48,2%</SpatialBadge>} />
        </div>
        <div className="mp-showcase-grid two">
          <SpatialPredictionCard label="Cenário preditivo na Câmara" title="Projeção de Salto para 116º Lugar" badge={<SpatialBadge tone="primary">↗ +364 posições</SpatialBadge>} actions={<SpatialActionGroup align="end"><SpatialButton variant="outline" size="sm">Simular cota</SpatialButton><SpatialButton variant="primary" size="sm">Ver pendentes</SpatialButton></SpatialActionGroup>}><p>Posição atual: <strong>480º de 511</strong> (34,6% pago vs. 68,5% média da Casa).</p><p>Liquidar <strong className="text-light-secondary">R$ 20.910.050,81</strong> empenhados desbloqueia o salto.</p></SpatialPredictionCard>
          <article className="mp-panel mp-kanban"><header><code>RP6–2026–40820014</code><SpatialBadge tone="error">Alta prioridade</SpatialBadge><ExternalLink aria-hidden="true" /></header><h3>Equipamentos de Atenção Básica — Zona Norte</h3><div className="mp-kanban-status"><span>● Oficial: Empenhado publicado (FNS)</span><strong>R$ 1.450.000,00</strong></div><div className="mp-kanban-note"><strong>Nota do Gabinete:</strong> Secretaria municipal confirmou envio do plano de trabalho até sexta-feira.</div></article>
        </div>
        <SpatialTelemetry sources={[{ name: 'Portal da Transparência', status: 'ok', detail: '38ms' }, { name: 'SIOP (Orçamento)', status: 'ok', detail: 'Cert A1 OK' }, { name: 'Transferegov', status: 'partial', detail: '142 sinc.' }, { name: 'FNS (Saúde Direta)', status: 'ok', detail: '100%' }]} />
      </ShowcaseSection>
    </ShowcaseShell>
  );
}

export function ButtonsShowcaseView() {
  const [year, setYear] = useState<'2024' | '2025' | '2026'>('2026');
  const [active, setActive] = useState(true);
  return <ShowcaseShell currentScreen="buttons" eyebrow="Mandato Prime • Controles Interativos" title="Botões & Elementos Interativos — Spatial UI" description="Botões táteis de ação, seletores segmentados de exercício, chips removíveis de filtro, interruptores e menus em vidro jateado.">
    <ShowcaseSection number="01." title="Botões de Ação & Estados" detail="Resposta tátil de 120ms cubic-bezier(0.16, 1, 0.3, 1)">
      <SpatialPanel padding="lg" className="mp-showcase-card">
        <div className="mp-button-showcase-row"><ShowcaseButton label="Primário (Azul Executivo)"><SpatialButton variant="primary" icon={<Download aria-hidden="true" />}>Exportar PDF</SpatialButton></ShowcaseButton><ShowcaseButton label="Liquidação (Esmeralda)"><SpatialButton variant="secondary">Registrar Pagamento</SpatialButton></ShowcaseButton><ShowcaseButton label="Outline / Fantasma"><SpatialButton variant="outline" icon={<Landmark aria-hidden="true" />}>Atualizar Retrato</SpatialButton></ShowcaseButton><ShowcaseButton label="Alerta / Destrutivo"><SpatialButton variant="destructive" icon={<Bell aria-hidden="true" />}>Registrar Retenção</SpatialButton></ShowcaseButton><ShowcaseButton label="Sincronizando"><SpatialButton variant="primary" loading loadingText="Sincronizando SIOP…" /></ShowcaseButton><ShowcaseButton label="Desabilitado"><SpatialButton variant="outline" disabled>Bloqueado</SpatialButton></ShowcaseButton></div>
        <hr /><span className="mp-showcase-label">Gatilhos de ícone</span><SpatialActionGroup><SpatialIconButton aria-label="Filtrar emendas" icon={<SlidersHorizontal aria-hidden="true" />} variant="outline" /><SpatialIconButton aria-label="Notificações" icon={<Bell aria-hidden="true" />} variant="outline" /><SpatialIconButton aria-label="Abrir portal externo" icon={<ExternalLink aria-hidden="true" />} variant="outline" /></SpatialActionGroup>
      </SpatialPanel>
    </ShowcaseSection>
    <ShowcaseSection number="01A." title="Três variações de ação com texto" detail="A intenção determina a variante, não apenas a cor">
      <div className="mp-button-variation-grid">
        <SpatialPanel padding="lg" className="mp-showcase-card"><span className="mp-showcase-label">Ação dominante</span><SpatialButton variant="primary">Exportar relatório</SpatialButton><p>Use para a próxima ação principal da região.</p></SpatialPanel>
        <SpatialPanel padding="lg" className="mp-showcase-card"><span className="mp-showcase-label">Operação positiva</span><SpatialButton variant="secondary">Registrar pagamento</SpatialButton><p>Use para uma operação positiva auxiliar.</p></SpatialPanel>
        <SpatialPanel padding="lg" className="mp-showcase-card"><span className="mp-showcase-label">Ação destrutiva</span><SpatialButton variant="destructive">Revogar acesso</SpatialButton><p>Use para remoção, revogação ou perda de acesso.</p></SpatialPanel>
      </div>
    </ShowcaseSection>
    <ShowcaseSection number="01B." title="Três variações por tamanho" detail="Área tátil e hierarquia visual">
      <SpatialPanel padding="lg" className="mp-showcase-card">
        <SpatialActionGroup>
          <ShowcaseButton label="Pequeno · 32px"><SpatialButton variant="primary" size="sm">Salvar rascunho</SpatialButton></ShowcaseButton>
          <ShowcaseButton label="Padrão · 38px"><SpatialButton variant="primary" size="md">Salvar rascunho</SpatialButton></ShowcaseButton>
          <ShowcaseButton label="Grande · 48px"><SpatialButton variant="primary" size="lg">Salvar rascunho</SpatialButton></ShowcaseButton>
        </SpatialActionGroup>
        <p>Use pequeno em toolbars densas, padrão em ações comuns e grande para a ação principal de uma área ou tela.</p>
      </SpatialPanel>
    </ShowcaseSection>
    <ShowcaseSection number="02." title="Seletores Segmentados, Chips de Filtro & Menu Vidro Jateado" detail="Estados selecionados e filtros removíveis" tone="secondary">
      <div className="mp-showcase-grid two"><SpatialPanel padding="lg" className="mp-showcase-card"><span className="mp-showcase-label">Seletor de exercício (interativo)</span><SpatialSegmented<'2024' | '2025' | '2026'> label="Seletor de exercício" value={year} onChange={setYear} options={[{ value: '2024', label: '2024' }, { value: '2025', label: '2025' }, { value: '2026', label: '2026' }]} /><span className="mp-showcase-label mt-4">Filtros selecionados (removíveis)</span><SpatialActionGroup><SpatialChip tone="secondary" onRemove={() => undefined} removeLabel="Remover filtro RP6">Tipo: RP6 Individual</SpatialChip><SpatialChip tone="primary" onRemove={() => undefined} removeLabel="Remover filtro Ministério">Ministério: Saúde</SpatialChip><SpatialChip tone="tertiary" onRemove={() => undefined} removeLabel="Remover filtro Status">Status: Aguardando Retorno</SpatialChip></SpatialActionGroup></SpatialPanel><SpatialPanel padding="lg" className="mp-showcase-card"><span className="mp-showcase-label">Menu de contexto</span><p>Filtros e seleção foram movidos para a seção de busca.</p></SpatialPanel></div>
    </ShowcaseSection>
    <ShowcaseSection number="03." title="Interruptores, Checkboxes & Controles de Seleção" detail="Estados binários e seleção explícita" tone="tertiary"><div className="mp-showcase-grid two"><SpatialPanel padding="lg" className="mp-showcase-card"><SpatialSwitch label="Sincronização automática SIOP & Transferegov" checked={active} onChange={event => setActive(event.target.checked)} /><SpatialSwitch label="Destacar empenhos retidos" /><hr /><label><input type="checkbox" defaultChecked /> Incluir RP6 Individual</label><label><input type="checkbox" /> Incluir RP8 Comissão</label></SpatialPanel><SpatialPanel padding="lg" className="mp-showcase-card"><span className="mp-showcase-label">Densidade da tabela (cards de rádio interativos)</span><div className="mp-radio-grid"><label className="mp-radio-demo selected"><input type="radio" name="density" defaultChecked /><strong>Confortável</strong><span>Linhas de 48px para revisão executiva</span></label><label className="mp-radio-demo"><input type="radio" name="density" /><strong>Compacta</strong><span>Linhas densas de 36px para auditoria</span></label></div></SpatialPanel></div></ShowcaseSection>
  </ShowcaseShell>;
}

function ShowcaseButton({ label, children }: { label: string; children: React.ReactNode }) { return <div className="flex flex-col gap-1.5"><span className="mp-showcase-label">{label}</span>{children}</div>; }

export function FormsShowcaseView() {
  const [quota, setQuota] = useState(50);
  const [ministry, setMinistry] = useState<'saude' | 'educacao'>('saude');
  const [peopleSelection, setPeopleSelection] = useState<string[]>(['ricardo', 'helena', 'elena']);
  const [proposalSelection, setProposalSelection] = useState<string[]>(['rp6-40820014']);
  const peopleOptions: SpatialOption[] = [
    { value: 'ricardo', label: 'Pref. Ricardo Nogueira', description: '@ricardo.nogueira' },
    { value: 'helena', label: 'Dra. Helena Prado', description: '@helena.prado' },
    { value: 'marcos', label: 'Ver. Marcos Tavares', description: '@marcos.tavares' },
    { value: 'carlos', label: 'Carlos Mendes', description: '@carlos.mendes' },
    { value: 'elena', label: 'Dep. Elena Vance', description: '@elena.vance' },
  ];
  const proposalOptions: SpatialOption[] = [
    { value: 'rp6-40820014', label: 'RP6–2026–40820014', description: 'Equipamentos de Atenção Básica · FNS' },
    { value: 'rp6-40820019', label: 'RP6–2026–40820019', description: 'Fundo Municipal de Saúde · Campinas' },
    { value: 'rp8-049182', label: 'RP8–049182/2026', description: 'Programa de atenção primária · Transferegov' },
    { value: 'rp6-40820103', label: 'RP6–2026–40820103', description: 'Plano de trabalho aguardando retorno' },
  ];
  return <ShowcaseShell currentScreen="forms" eyebrow="Mandato Prime • Entrada & Consulta" title="Controles de Formulário & Inputs — Spatial UI" description="Bordas atômicas, campos monetários tabulares, separação clara entre dados oficiais e registros manuais, e estados de validação.">
    <ShowcaseSection number="01." title="Texto, Valores Monetários & Validação" detail="Campos semânticos com estados válidos e inválidos"><SpatialPanel padding="lg" className="mp-form-showcase-grid"><label>Entidade beneficiária<SpatialInput placeholder="Ex: Fundo Municipal de Saúde" /><small>Razão social oficial ou prefeitura</small></label><label>Valor indicado (LOA)<SpatialInput prefix="R$" suffix="BRL" value="1.450.000,00" readOnly /><small>Alinhado com numerais tabulares</small></label><label>Código da emenda (Validado)<SpatialInput mono value="RP6–2026–40820014" valid readOnly /><small>Sincronizado com registro oficial SIOP</small></label><label>CNPJ do Beneficiário<SpatialInput mono value="12.345.678/0001" aria-invalid="true" readOnly /><small className="text-light-error">Informe um CNPJ válido com 14 dígitos</small></label><label className="muted">Nº Proposta Transferegov<SpatialInput mono value="049182/2026" readOnly /><small>Somente leitura via API oficial</small></label></SpatialPanel></ShowcaseSection>
    <ShowcaseSection number="02." title="Busca, Seleção & Datas" detail="Entradas que alteram o recorte da consulta" tone="secondary">
      <SpatialPanel padding="lg" className="mp-form-showcase-grid mp-form-showcase-combined">
        <div className="mp-form-showcase-segment">
          <SpatialMultiSelect label="Marcar pessoas nesta foto" triggerLabel={<><UserRoundPlus className="mp-multiselect-trigger-icon" size={15} aria-hidden="true" /><span>Marcar pessoas nesta foto</span></>} options={peopleOptions} value={peopleSelection} onChange={setPeopleSelection} placeholder="Pesquisar por nome ou @usuário…" visual="people" showFooter={false} chipsPosition="before" showLabel={false} matchTriggerWidth triggerClassName="mp-multiselect-trigger-primary" />
        </div>
        <div className="mp-form-showcase-segment">
          <SpatialMultiSelect label="Selecionar propostas" triggerLabel={<><ListChecks className="mp-multiselect-trigger-icon" size={15} aria-hidden="true" /><span>Selecionar propostas</span></>} options={proposalOptions} value={proposalSelection} onChange={setProposalSelection} placeholder="Pesquisar por número, objeto ou beneficiário…" help="A seleção preserva o código oficial e a fonte de cada proposta." visual="people" showAvatar={false} showFooter={false} chipsPosition="before" showLabel={false} matchTriggerWidth triggerClassName="mp-multiselect-trigger-primary" />
        </div>
        <SpatialSelectField<'saude' | 'educacao'> label="Ministério / Eixo orçamentário" value={ministry} onChange={setMinistry} options={[{ value: 'saude', label: 'Ministério da Saúde', description: 'Recalcula KPIs e gráficos' }, { value: 'educacao', label: 'Ministério da Educação', description: 'Recalcula KPIs e gráficos' }]} />
        <label>Prazo de liquidação<SpatialInput icon={<CalendarDays aria-hidden="true" />} type="date" defaultValue="2026-12-15" /><small>Meta para pagamento em conta</small></label>
        <label>Horário de liquidação<SpatialInput icon={<Clock3 aria-hidden="true" />} type="time" defaultValue="10:30" /><small>Janela prevista para pagamento em conta</small></label>
      </SpatialPanel>
    </ShowcaseSection>
    <ShowcaseSection number="03." title="Notas Internas, Slider de Cota & Envio de Dossiê" detail="Dados manuais separados das fontes oficiais" tone="tertiary"><div className="mp-showcase-grid three"><SpatialPanel padding="lg" className="mp-showcase-card"><span className="mp-showcase-label">Nota de planejamento do gabinete</span><SpatialTextarea showCount maxLength={500} placeholder="Adicione anotações de acompanhamento, contato da prefeitura ou pendências..." /></SpatialPanel><SpatialPanel padding="lg" className="mp-showcase-card"><SpatialSlider label="Cota mínima obrigatória (Saúde)" value={quota} onChange={setQuota} /><p>Ajuste o limite constitucional de destinação à saúde.</p></SpatialPanel><SpatialFileUpload label="Enviar plano de trabalho" help="PDF ou certificado digital A1 até 25 MB" accept="application/pdf" maxBytes={25 * 1024 * 1024} onSelect={() => undefined} /></div></ShowcaseSection>
  </ShowcaseShell>;
}
