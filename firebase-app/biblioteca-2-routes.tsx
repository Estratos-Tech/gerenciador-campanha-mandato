import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import ProductionPage from '@/app/production-page';
import '../app/globals.css';

const parameters = new URLSearchParams(location.search);
const route = parameters.get('route') || '/';
if (location.pathname.endsWith('/biblioteca-2-routes.html')) {
  const destination = new URL(route, location.origin);
  parameters.delete('route');
  for (const [name, value] of parameters) destination.searchParams.set(name, value);
  history.replaceState(null, '', `${destination.pathname}${destination.search}`);
}
const root = createRoot(document.getElementById('root')!);
root.render(<BrowserRouter><div className="b2 px-4 py-2 text-sm" role="note">Prévia offline com dados fictícios. Gravações bloqueadas.</div><ProductionPage /></BrowserRouter>);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
