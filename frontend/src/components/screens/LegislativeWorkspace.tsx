'use client';

import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import Link from 'next/link';
import { useMandato } from '@/components/MandatoProvider';
import { GlassPanel } from '@/components/ui/SpatialPrimitives';
import { SavedLegislativeResearchView } from './SavedLegislativeResearchView';
import styles from './legislative-research/workspace.module.css';

const Production = dynamic(() => import('./legislative-research/ProductionWorkspace').then(m => m.ProductionWorkspace));

export function LegislativeWorkspace({ initialMode = 'research' }: { initialMode?: 'research' | 'tracking' }) {
  const { user, accessContext, navigationContext } = useMandato();
  const params = useSearchParams();
  const router = useRouter();
  const tenantId = accessContext?.workspace?.tenantId;
  const permissions = navigationContext?.effectivePermissionIds ?? [];
  const research = permissions.includes('legislativo.pesquisa.read');
  const tracking = permissions.includes('legislativo.proposicoes.read');
  const house = params.get('house'), id = params.get('id');
  const legacyTrackingLink = initialMode === 'research' && tracking &&
    (house === 'camara' || house === 'senado') && !!id && /^[1-9]\d{0,17}$/.test(id);

  useEffect(() => {
    if (tenantId && legacyTrackingLink && house && id) {
      router.replace('/producao-legislativa?' + new URLSearchParams({ house, id }).toString());
    }
  }, [tenantId, legacyTrackingLink, house, id, router]);

  if (!tenantId) return <GlassPanel><p role="alert">Acesso legislativo indisponível para este perfil.</p></GlassPanel>;
  if (legacyTrackingLink) return <p role="status">Abrindo a tramitação em Produção Legislativa…</p>;
  if (initialMode === 'tracking' ? !tracking : !research) {
    return <GlassPanel>
      <p role="alert">Acesso legislativo indisponível para este perfil.</p>
      {initialMode === 'research' && tracking && <Link href="/producao-legislativa">Abrir Produção Legislativa</Link>}
    </GlassPanel>;
  }
  return <div className={styles.workspace} key={`${user?.uid}:${tenantId}`}>
    {initialMode === 'tracking' ? <Production tenantId={tenantId} /> : <SavedLegislativeResearchView />}
  </div>;
}
