'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { OfficialSourceSearch } from './official-source-search';
import { TopicNewsSearch } from './topic-news-search';

export function LegislativeResearchView({ tenantId }: { tenantId: string }) {
  const [tab, setTab] = useState('official');
  return <div className="space-y-6">
    <nav aria-label="Abas da pesquisa legislativa" className="flex flex-wrap gap-3">
      <Button variant={tab === 'official' ? 'default' : 'outline'} onClick={() => setTab('official')}>Temas e fontes oficiais</Button>
      <Button variant={tab === 'news' ? 'default' : 'outline'} onClick={() => setTab('news')}>Notícias por tema</Button>
    </nav>
    <p className="text-sm text-muted-foreground">Pesquise quando precisar. Os resultados ficam temporariamente nesta sessão, sem histórico salvo, coleta agendada ou envio automático.</p>
    {tab === 'official' ? <OfficialSourceSearch key={tenantId} tenantId={tenantId} /> : <TopicNewsSearch key={tenantId} tenantId={tenantId} />}
  </div>;
}
