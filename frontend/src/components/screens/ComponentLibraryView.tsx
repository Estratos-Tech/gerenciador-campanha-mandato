'use client';

import { useState } from 'react';
import { Check, Copy, Info, RefreshCw, Search, ShieldCheck, Sparkles, X } from 'lucide-react';
import {
  SpatialActionGroup,
  SpatialAlert,
  SpatialBadge,
  SpatialButton,
  SpatialChip,
  SpatialEmptyState,
  SpatialIconButton,
  SpatialLinkButton,
  SpatialPanel,
  SpatialSegmented,
  SpatialText,
  SpatialThemeSwitch,
  SpatialToggleButton,
} from '@/design-system';
import { useMandato } from '@/components/MandatoProvider';

/** Catálogo visual público dos componentes compartilhados do Mandato Prime. */
export function ComponentLibraryView() {
  const { darkMode, toggleDarkMode } = useMandato();
  const [segmentedValue, setSegmentedValue] = useState<'lista' | 'grade'>('lista');
  const [year, setYear] = useState<'2024' | '2025' | '2026'>('2026');
  const [selected, setSelected] = useState(false);
  const [chipVisible, setChipVisible] = useState(true);

  return (
    <main className="min-h-screen p-4 sm:p-6 lg:p-8">
      <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="text-label-sm uppercase text-light-primary dark:text-dark-primary">Mandato Prime · Spatial UI</span>
            <h1 className="mt-1 font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">Biblioteca de componentes</h1>
            <p className="mt-1 max-w-2xl text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Catálogo vivo das primitivas e moléculas compartilhadas. Cada exemplo usa o mesmo contrato disponível para as telas do produto.
            </p>
          </div>
          <SpatialThemeSwitch dark={darkMode} onChange={value => { if (value !== darkMode) toggleDarkMode(); }} compact />
        </header>

        <SpatialPanel padding="lg" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <SpatialText variant="heading">Catálogo visual</SpatialText>
              <p className="mt-1 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Componentes reais do design system, com seus estados e contratos semânticos.</p>
            </div>
            <SpatialLinkButton href="/gestao-acessos" variant="outline" size="sm">Abrir Gestão de Acessos</SpatialLinkButton>
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-label-sm uppercase text-light-outline dark:text-dark-outline">Seletor de exercício (interativo)</span>
            <SpatialSegmented<'2024' | '2025' | '2026'>
              label="Seletor de exercício"
              value={year}
              onChange={setYear}
              options={[{ value: '2024', label: '2024' }, { value: '2025', label: '2025' }, { value: '2026', label: '2026' }]}
            />
          </div>
          <SpatialActionGroup>
            <SpatialLinkButton href="/biblioteca-componentes/atomos" variant="outline" size="sm">Átomos & moléculas</SpatialLinkButton>
            <SpatialLinkButton href="/biblioteca-componentes/botoes" variant="outline" size="sm">Botões & interações</SpatialLinkButton>
            <SpatialLinkButton href="/biblioteca-componentes/formularios" variant="outline" size="sm">Formulários & inputs</SpatialLinkButton>
            <SpatialLinkButton href="/biblioteca-componentes/modais" variant="outline" size="sm">Modais</SpatialLinkButton>
            <SpatialLinkButton href="/biblioteca-componentes/cards" variant="outline" size="sm">Cards & containers</SpatialLinkButton>
          </SpatialActionGroup>
        </SpatialPanel>

        <div className="grid gap-6 lg:grid-cols-2">
            <SpatialPanel padding="lg" className="flex flex-col gap-4">
              <div>
                <SpatialText variant="heading">Ações com texto</SpatialText>
                <p className="mt-1 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Use a variante pela intenção da ação, não apenas pela cor.</p>
              </div>
              <SpatialActionGroup>
                <SpatialButton variant="primary" icon={<Sparkles aria-hidden="true" />}>Ação principal</SpatialButton>
                <SpatialButton variant="secondary" icon={<Check aria-hidden="true" />}>Confirmar</SpatialButton>
                <SpatialButton variant="outline" icon={<RefreshCw aria-hidden="true" />}>Atualizar</SpatialButton>
                <SpatialButton variant="ghost">Ação discreta</SpatialButton>
                <SpatialButton variant="destructive" icon={<X aria-hidden="true" />}>Remover</SpatialButton>
              </SpatialActionGroup>
              <SpatialActionGroup align="end">
                <SpatialButton variant="outline" disabled>Indisponível</SpatialButton>
                <SpatialButton variant="primary" loading loadingText="Salvando…">Salvar</SpatialButton>
              </SpatialActionGroup>
            </SpatialPanel>

            <SpatialPanel padding="lg" className="flex flex-col gap-4">
              <div>
                <SpatialText variant="heading">Ações compactas</SpatialText>
                <p className="mt-1 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Ícones sozinhos exigem nome acessível; links preservam navegação.</p>
              </div>
              <SpatialActionGroup>
                <SpatialIconButton aria-label="Pesquisar" icon={<Search aria-hidden="true" />} variant="outline" />
                <SpatialIconButton aria-label="Copiar identificador" icon={<Copy aria-hidden="true" />} variant="ghost" />
                <SpatialLinkButton href="/gestao-acessos" variant="outline" size="sm">Ver permissões</SpatialLinkButton>
              </SpatialActionGroup>
              <SpatialSegmented<'lista' | 'grade'>
                label="Modo de visualização"
                value={segmentedValue}
                onChange={setSegmentedValue}
                options={[{ value: 'lista', label: 'Lista' }, { value: 'grade', label: 'Grade' }]}
              />
            </SpatialPanel>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
            <SpatialPanel padding="lg" className="flex flex-col gap-4">
              <SpatialText variant="heading">Seleção e filtros</SpatialText>
              <SpatialActionGroup>
                <SpatialToggleButton pressed={selected} onPressedChange={setSelected} variant="outline">{selected ? 'Selecionado' : 'Selecionar'}</SpatialToggleButton>
                {chipVisible && <SpatialChip tone="primary" onRemove={() => setChipVisible(false)} removeLabel="Remover filtro de emendas">Emendas 2026</SpatialChip>}
                <SpatialBadge tone="secondary">Ativo</SpatialBadge>
              </SpatialActionGroup>
              <SpatialAlert tone="info" title="Semântica">Estados selecionados usam `aria-pressed`; filtros removíveis nomeiam sua ação.</SpatialAlert>
            </SpatialPanel>
            <SpatialPanel padding="lg" className="flex flex-col gap-4">
              <SpatialText variant="heading">Vazio e carregamento</SpatialText>
              <SpatialEmptyState
                icon={<ShieldCheck aria-hidden="true" />}
                title="Nenhum resultado neste recorte"
                description="Ajuste os filtros ou consulte outro exercício para encontrar registros autorizados."
                action={<SpatialButton variant="outline" icon={<RefreshCw aria-hidden="true" />}>Limpar filtros</SpatialButton>}
              />
            </SpatialPanel>
        </div>

        <SpatialPanel padding="lg" className="flex flex-col gap-4">
            <SpatialText variant="heading">Mensagens de estado</SpatialText>
            <SpatialAlert tone="success" title="Concluído" action={<SpatialButton variant="ghost">Ver recibo</SpatialButton>}>A alteração foi aplicada ao gabinete.</SpatialAlert>
            <SpatialAlert tone="warning" title="Atenção">A fonte oficial está parcialmente disponível; o resultado permanece identificado como parcial.</SpatialAlert>
            <SpatialAlert tone="error" title="Não foi possível concluir" action={<SpatialButton variant="outline">Tentar novamente</SpatialButton>}>Revise a permissão e repita a operação quando o acesso estiver disponível.</SpatialAlert>
            <SpatialAlert tone="info" title="Informação"><Info className="mr-1 inline h-4 w-4" aria-hidden="true" />As mensagens anunciam o estado sem depender somente da cor.</SpatialAlert>
          </SpatialPanel>
        <footer className="text-body-sm text-light-outline dark:text-dark-outline">
          Rota de revisão visual: <code className="font-mono">/biblioteca-componentes</code>
        </footer>
      </div>
    </main>
  );
}
