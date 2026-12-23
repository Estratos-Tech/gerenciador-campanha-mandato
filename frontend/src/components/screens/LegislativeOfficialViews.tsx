'use client';
import { SpatialButton } from '@/design-system';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useMandato } from '@/components/MandatoProvider';
import { GlassPanel } from '@/components/ui/SpatialPrimitives';
import { LegislativeWorkspace } from './LegislativeWorkspace';
import { LegislativeMonitors } from './legislative-research/LegislativeMonitors';
import styles from './legislative-research/workspace.module.css';
import shellStyles from '@/components/navigation/figma-shell.module.css';

const TopicNews = dynamic(() => import('./legislative-research/topic-news-search').then(module => module.TopicNewsSearch));

export function ProducaoLegislativaView() {
  return <LegislativeWorkspace initialMode="tracking" />;
}

export function MonitoramentoLegislativoView() {
  const { user, accessContext, navigationContext } = useMandato();
  const params = useSearchParams();
  const topicParam = params.get('tema')?.trim() || '';
  const initialTopic = topicParam.length >= 3 && topicParam.length <= 150 ? topicParam : '';
  const [mode, setMode] = useState<'news' | 'monitors'>('monitors');
  const [newsTopic, setNewsTopic] = useState('');
  const [tabHost, setTabHost] = useState<HTMLElement | null>(null);
  useEffect(() => { setTabHost(document.getElementById('monitor-tabs-slot')); }, []);
  const tenantId = accessContext?.workspace?.tenantId;
  if (!tenantId || !navigationContext?.effectivePermissionIds.includes('legislativo.monitores.manage'))
    return <GlassPanel className="p-gutter-lg"><p role="alert">Acesso ao monitoramento legislativo indisponível para este perfil.</p></GlassPanel>;
  const tabs = <nav aria-label="Consultas e monitores" className={shellStyles.monitorTabs}><SpatialButton variant="outline" type="button" aria-current={mode === 'monitors' ? 'page' : undefined} onClick={() => setMode('monitors')}>Temas acompanhados e alertas</SpatialButton><SpatialButton variant="outline" type="button" aria-current={mode === 'news' ? 'page' : undefined} onClick={() => setMode('news')}>Notícias por tema</SpatialButton></nav>;
  return <div className={`${styles.workspace} ${styles.monitorWorkspace}`}>
    {tabHost && createPortal(tabs, tabHost)}
    <div className={shellStyles.monitorTabsMobile}>
      <nav aria-label="Área legislativa" className={shellStyles.mobileMonitorNav}>
        {navigationContext?.destinationIds.includes('legislative.research') ? <Link href="/pesquisa-legislativa">Pesquisa e tramitação</Link> : <span aria-disabled="true">Pesquisa e tramitação</span>}
        {navigationContext?.destinationIds.includes('legislative.drafts') ? <Link href="/cadastro-proposicao">Minutas</Link> : <span aria-disabled="true">Minutas</span>}
        <details>
          <summary>Monitoramento</summary>
          <div><SpatialButton variant="outline" type="button" onClick={(event) => {setMode('monitors'); event.currentTarget.closest('details')?.removeAttribute('open');}}>Temas acompanhados e alertas</SpatialButton><SpatialButton variant="outline" type="button" onClick={(event) => {setMode('news'); event.currentTarget.closest('details')?.removeAttribute('open');}}>Notícias por tema</SpatialButton></div>
        </details>
      </nav>
    </div>
    <header className="legislative-page-heading"><h1>Monitoramento Legislativo</h1><p>Configure temas acompanhados, revise cobertura por fonte, acompanhe entregas via WhatsApp e consulte notícias relacionadas.</p></header>
    <div className="legislative-workspace">{mode === 'news' ? <TopicNews key={`${user?.uid}:${tenantId}:${newsTopic}`} tenantId={tenantId} initialTopic={newsTopic} /> : <LegislativeMonitors key={`${user?.uid}:${tenantId}:${initialTopic}`} initialTopic={initialTopic} onNews={(topic) => {setNewsTopic(topic); setMode('news');}} />}</div>
  </div>;
}
