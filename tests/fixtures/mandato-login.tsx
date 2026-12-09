// Isolated C01 fixture with the real login gate. All Firebase boundaries are replaced by Vite aliases.
import { useEffect, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { FirebaseLoginGate } from '../../app/login/firebase-login-gate';
import { session, metrics, subscribeMetrics, getRevision, updateMetrics, changeUser, finishOld, finishNew, requestCount } from './mandato-login-environment';
import '../../app/globals.css';

function PrivateBoundary() {
  useEffect(() => { ++metrics.mounted; updateMetrics(); return () => { ++metrics.cleaned; updateMetrics(); }; }, []);
  return <main data-fixture-authorized="true"><p>Entrada autorizada na fixture C01</p><button onClick={session.signOut}>Sair da fixture</button></main>;
}
function Fixture() {
  useSyncExternalStore(session.subscribe, session.getSnapshot);
  useSyncExternalStore(subscribeMetrics, getRevision);
  const state = session.getSnapshot();
  return <>
    <MemoryRouter initialEntries={['/emendas']}><FirebaseLoginGate>{() => <PrivateBoundary />}</FirebaseLoginGate></MemoryRouter>
    {new URLSearchParams(location.search).has('controls') && <aside aria-label="Controles da fixture C01" style={{ padding: 16, background: '#fff', color: '#111' }}>
      <p role="status">Cenário controlado · {state.phase} · solicitações: {requestCount()} · perfis: {metrics.profiles} · montagens: {metrics.mounted} · limpezas: {metrics.cleaned}</p>
      <button onClick={() => void session.signOut()}>Simular logout</button>{' '}
      <button onClick={() => changeUser('other-user')}>Simular outra sessão</button>{' '}
      <button onClick={finishOld}>Concluir resposta antiga</button>{' '}
      <button onClick={finishNew}>Concluir nova resposta</button>
    </aside>}
  </>;
}
createRoot(document.getElementById('root')!).render(<Fixture />);
