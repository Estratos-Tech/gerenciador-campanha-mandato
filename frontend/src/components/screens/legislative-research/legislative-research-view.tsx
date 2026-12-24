'use client';
import { useRouter } from 'next/navigation';
import { useMandato } from '@/components/MandatoProvider';
import { OfficialSourceSearch } from './official-source-search';

export function LegislativeResearchView({ tenantId }: { tenantId: string }) {
  const router = useRouter();
  const { navigationContext } = useMandato();
  const canInspect = navigationContext?.destinationIds.includes('legislative.production');
  return <div className="legislative-workspace space-y-6">
    <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Os resultados desta consulta são temporários e ficam disponíveis durante esta sessão.</p>
    <OfficialSourceSearch key={tenantId} tenantId={tenantId} onInspect={canInspect ? target => router.push('/producao-legislativa?' + new URLSearchParams(target)) : undefined} />
  </div>;
}
