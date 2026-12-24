'use client';

import dynamic from 'next/dynamic';
import { usePathname, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useMandato } from '@/components/MandatoProvider';
import { GlassPanel } from '@/components/ui/SpatialPrimitives';
import { SavedLegislativeResearchView } from './SavedLegislativeResearchView';
import styles from './legislative-research/workspace.module.css';

const Production = dynamic(() => import('./legislative-research/ProductionWorkspace').then(m => m.ProductionWorkspace));

export function LegislativeWorkspace({ initialMode = 'research' }: { initialMode?: 'research' | 'tracking' }) {
  const { user, accessContext, navigationContext } = useMandato();
  const params = useSearchParams();
  const pathname = usePathname();
  const tenantId = accessContext?.workspace?.tenantId;
  const permissions = navigationContext?.effectivePermissionIds ?? [];
  const research = permissions.includes('legislativo.pesquisa.read') && !!navigationContext?.destinationIds.includes('legislative.research');
  const tracking = permissions.includes('legislativo.proposicoes.read') && !!navigationContext?.destinationIds.includes('legislative.production');
  const house = params.get('house'), id = params.get('id');
  const linkedProposition = (house === 'camara' || house === 'senado') && !!id && /^[1-9]\d{0,17}$/.test(id);
  const requestedTracking = initialMode === 'tracking' || pathname === '/producao-legislativa' || pathname === '/legislativo/producao' ||
    params.get('view') === 'tracking' || linkedProposition;
  const mode = requestedTracking || (!research && tracking) ? 'tracking' : 'research';

  if (!tenantId) return <GlassPanel><p role="alert">Acesso legislativo indisponível para este perfil.</p></GlassPanel>;
  if (mode === 'tracking' ? !tracking : !research) {
    return <GlassPanel>
      <p role="alert">Acesso legislativo indisponível para este perfil.</p>
      {research && <Link href="/pesquisa-legislativa">Abrir Pesquisa Legislativa</Link>}
    </GlassPanel>;
  }
  return <div className={styles.workspace} key={`${user?.uid}:${tenantId}`}>
    {mode === 'tracking' ? <Production tenantId={tenantId} /> : <SavedLegislativeResearchView />}
  </div>;
}
