import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, StitchPageLoading } from '../components/stitch/components';
import { createStitchOnboardingSource } from '../lib/stitch-onboarding-source';
import type { OnboardingRequest } from '../app/stitch-test/onboarding-source';

type View = { tenantId: string; status: 'onboarding' | 'active'; revision: number; data: { identity: { source: string; name: string; uf: string } | null; baseYear: number | null; sourceMode: 'public' | 'authenticated' | null }; requirements: Array<{ code: string; status: 'ready' | 'pending' }> };
const labels: Record<string, string> = { official_identity: 'Identidade parlamentar', exercise: 'Exercício', integration_preferences: 'Integrações', initial_manager: 'Gestor inicial' };
function validView(value: unknown): value is View {
  if (!value || typeof value !== 'object') return false;
  const view = value as View;
  return typeof view.tenantId === 'string' && (view.status === 'active' || view.status === 'onboarding') && Number.isSafeInteger(view.revision) && !!view.data && Array.isArray(view.requirements) && view.requirements.length === 4 && Object.keys(labels).every(code => view.requirements.some(item => item.code === code && ['ready', 'pending'].includes(item.status)));
}
export function StitchTestOnboarding() {
  const source = useMemo(() => createStitchOnboardingSource(import.meta.env.MODE.toUpperCase()), []);
  const [view, setView] = useState<View | null>(null);
  const [year, setYear] = useState('2026');
  const [mode, setMode] = useState<'public' | 'authenticated'>('public');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef<{ key: string; id: string } | null>(null);
  async function refresh() {
    const response = await source.request({ version: 1, action: 'get' });
    if (!validView(response)) throw new Error('Resposta incompatível');
    setView(response);
  }
  useEffect(() => { let active = true; source.request({ version: 1, action: 'get' }).then(response => { if (!validView(response)) throw new Error('Resposta incompatível'); if (active) setView(response); }).catch(() => { if (active) setMessage('Não foi possível carregar a configuração.'); }); return () => { active = false; }; }, [source]);
  async function mutate(action: 'exercise' | 'integration' | 'complete') {
    if (!view || busy) return;
    const data = action === 'exercise' ? { baseYear: Number(year) } : action === 'integration' ? { sourceMode: mode } : undefined;
    const key = JSON.stringify({ action, data, revision: view.revision });
    if (pending.current?.key !== key) pending.current = { key, id: crypto.randomUUID() };
    const operationId = pending.current.id;
    const request: OnboardingRequest = action === 'complete' ? { version: 1, action: 'complete', operationId, expectedRevision: view.revision } : { version: 1, action: 'save', operationId, expectedRevision: view.revision, step: action, data: data! };
    setBusy(true); setMessage('');
    try {
      const result = await source.request(request);
      if (!result || typeof result !== 'object' || !('version' in result) || result.version !== 1 || !('operationId' in result) || result.operationId !== operationId || !('status' in result) || result.status !== 'completed' || !('resourceId' in result) || result.resourceId !== view.tenantId || !('revision' in result) || !Number.isSafeInteger(result.revision)) throw new Error('Recibo inválido');
      pending.current = null; await refresh(); setMessage(action === 'complete' ? 'Gabinete ativado em TEST.' : 'Etapa salva em TEST.');
    } catch { setMessage('Não foi possível confirmar a operação. Confira os requisitos e tente novamente.'); }
    finally { setBusy(false); }
  }
  if (!view) return <StitchPageLoading label={message || 'Carregando configuração…'}/>;
  return <Card title="Configuração inicial do gabinete">
    <p className="text-body-sm mb-4">Onboarding legado em TEST. Nenhum dado é enviado ao backend.</p>
    <ol className="grid sm:grid-cols-2 gap-2 mb-6">{view.requirements.map(item => <li key={item.code}>{labels[item.code]}: <strong>{item.status === 'ready' ? 'Pronto' : 'Pendente'}</strong></li>)}</ol>
    <section className="mb-6"><h3 className="font-headline text-title-md">Identidade parlamentar</h3><p>{view.data.identity ? `${view.data.identity.name} · ${view.data.identity.source === 'camara' ? 'Câmara' : 'Senado'} · ${view.data.identity.uf.toUpperCase()}` : 'Aguardando validação administrativa.'}</p></section>
    <section className="mb-6"><h3 className="font-headline text-title-md">Exercício de referência</h3><form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); void mutate('exercise'); }}><label className="text-label-lg">Ano<input className="stitch-input" type="number" min={2000} max={2100} value={year} onChange={e => setYear(e.target.value)} required disabled={busy || view.status === 'active'}/></label><Button type="submit" disabled={busy || view.status === 'active'}>Salvar exercício</Button></form></section>
    <section className="mb-6"><h3 className="font-headline text-title-md">Preferência de integração</h3><form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); void mutate('integration'); }}><label className="text-label-lg">Fonte<select className="stitch-input" value={mode} onChange={e => setMode(e.target.value as typeof mode)} disabled={busy || view.status === 'active'}><option value="public">Fontes públicas</option><option value="authenticated">Fontes autenticadas</option></select></label><Button type="submit" disabled={busy || view.status === 'active'}>Salvar preferência</Button></form><p className="text-body-sm mt-2">A preferência não configura credenciais nem confirma sincronização.</p></section>
    <section><h3 className="font-headline text-title-md">Prontidão para ativar</h3>{view.status !== 'active' && <div className="flex flex-wrap gap-2 mt-3"><Button variant="secondary" disabled={busy || view.requirements.find(item => item.code === 'initial_manager')?.status === 'ready'} onClick={() => { source.markManagerReady(); void refresh(); }}>Simular preparação do gestor</Button><Button disabled={busy || view.requirements.some(item => item.status !== 'ready')} onClick={() => void mutate('complete')}>Concluir e ativar</Button></div>}{view.status === 'active' && <Link className="underline" to="/entrar">Ir para o login</Link>}</section>
    {message && <p role="status" className="mt-4">{message}</p>}
  </Card>;
}
