'use client';
import { useState } from 'react';
import { OfficialSourceSearch } from './official-source-search';
import { TopicNewsSearch } from './topic-news-search';
import { LegislativeTrackingView } from './legislative-tracking-view';
import type { PropositionTarget } from './legislative-tracking-panels';

export function LegislativeResearchView({ tenantId }: { tenantId: string }) {
  const [tab, setTab] = useState('official');
  const [target, setTarget] = useState<PropositionTarget | null>(null);
  return <div className="legislative-workspace space-y-6">
    <nav aria-label="Abas da pesquisa legislativa" className="legislative-tabs">
      <button type="button" aria-current={tab === 'official' ? 'page' : undefined} onClick={() => setTab('official')}>Temas e fontes oficiais</button>
      <button type="button" aria-current={tab === 'tracking' ? 'page' : undefined} onClick={() => { setTarget(null); setTab('tracking'); }}>Produção e tramitação</button>
      <button type="button" aria-current={tab === 'news' ? 'page' : undefined} onClick={() => setTab('news')}>Notícias por tema</button>
    </nav>
    <p className="text-sm text-muted-foreground">Pesquise quando precisar. Os resultados ficam temporariamente nesta sessão, sem histórico salvo, coleta agendada ou envio automático.</p>
    <div hidden={tab !== 'official'}><OfficialSourceSearch key={tenantId} tenantId={tenantId} active={tab === 'official'} onInspect={value => { setTarget(value); setTab('tracking'); }} /></div>
    <div hidden={tab !== 'tracking'}><LegislativeTrackingView key={tenantId} tenantId={tenantId} active={tab === 'tracking'} initialTarget={target} /></div>
    {tab === 'news' && <TopicNewsSearch key={tenantId} tenantId={tenantId} />}
  </div>;
}
