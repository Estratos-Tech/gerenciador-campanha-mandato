import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { getTestOfficeLabel } from '../app/stitch-test/platform-source';
import { createTestContractSource, createTestStore } from '../app/stitch-test/contract-source';
import { createStitchContractSource, firebaseContractSource } from '../lib/stitch-contract-source';
import { validLeader, page, offices, confirmedOperation, type Leader } from '../lib/mandato-workbench';
import { createTestAccessSession, type AccessScenario } from '../app/stitch-test/access-session';
import type { MandatoSession, MandatoSessionState } from '../lib/mandato-session';
import { createStitchNavigationSession } from '../lib/stitch-navigation-session';
import { createStitchNavigationSource } from '../lib/stitch-navigation-source';
import { createRoot } from 'react-dom/client';
import { HashRouter, Link, useLocation, useNavigate } from 'react-router-dom';
import { Button, Card, DialogExample, Icon } from '../components/stitch/components';
import './stitch-shell-preview.css';
import { StitchTestActivation } from './stitch-test-activation';
import { StitchPlatformConsole } from './stitch-platform-console';
import { StitchTeamPage, StitchIntegrationsPage, StitchSelfPage, StitchPublicIntake } from './stitch-office-pages';
import { StitchBudgetDashboard } from './stitch-budget-page';
import { StitchHousePosition } from './stitch-house-position';
import { StitchAmendmentsConsultation } from './stitch-amendments-consultation';

const modules = [
  { id: 'office', name: 'Gestão do Gabinete', pages: [['equipe','Equipe e permissões','groups'],['integracoes','Certificado A1 & APIs','settings'],['perfil','Meu perfil','person'],['alertas','Central de alertas','notifications']] },
  { id: 'legislative', name: 'Legislativo', pages: [['producao','Produção e tramitação','account_balance'],['monitores','Monitoramento por tema','add_alert'],['minutas','Proposições internas','edit_note'],['pesquisa','Pesquisa legislativa','search'],['noticias','Comunicação e notícias','newspaper']] },
  { id: 'budget', name: 'Orçamento', pages: [['dashboard','Dashboard executivo','dashboard'],['posicao','Posição na Câmara','leaderboard'],['consulta','Consulta & Filtros','search'],['kanban','Acompanhamento (Kanban)','view_kanban'],['beneficiarios','Beneficiários & Entidades','apartment'],['documentos','Empenhos & Ordens','receipt_long'],['registros','Registros Manuais','edit_note'],['alertas','Alertas de execução','warning'],['financeiro','Controle de gastos','payments'],['pagamentos','Pagamentos','account_balance_wallet'],['reembolsos','Notas e reembolsos','receipt']] },
  { id: 'political', name: 'Atuação Política', pages: [['carometro','Carômetro','groups'],['recepcao','Recepção','badge'],['territorio','Território','map'],['eventos','Agenda e eventos','event'],['qr','QRCode Avulso','qr_code_2'],['resultado','Meu resultado','bar_chart'],['eleicoes','Resultados eleitorais','how_to_vote'],['estrategias','Estratégias','insights'],['relatorios','Retrospectiva e relatórios','description']] },
];
const stitchBudgetSidebarIds = ['dashboard', 'posicao', 'consulta', 'kanban', 'beneficiarios', 'documentos', 'registros', 'alertas'];
const requiredDestinationPermissions: Record<string, string> = {
  'office.team': 'gabinete.equipe.read',
  'office.integrations': 'gabinete.integracoes.read',
  'office.self': 'gabinete.perfil.self.read',
  'political.leaders': 'politica.liderancas.read',
  'budget.dashboard': 'orcamento.emendas.read',
  'budget.housePosition': 'orcamento.emendas.read',
  'budget.amendments': 'orcamento.emendas.read',
};
const eventPages = [['agenda','Agenda oficial','calendar_month'],['portaria','Portaria','qr_code_scanner'],['comunicacao','Comunicação','send'],['pesquisas','Pesquisas','poll']];
const fieldClass = 'stitch-input';
declare const __STITCH_BUILD_TIME__: string;
const buildTime = new Date(__STITCH_BUILD_TIME__);

function Library() {
  const [tab, setTab] = useState('Tokens e tipografia');
  const [notice, setNotice] = useState('');
  const [range, setRange] = useState('50');
  const [busy, setBusy] = useState(false);
  const tabs = ['Tokens e tipografia','Átomos e moléculas','Botões e interações','Controles e inputs','Cards e containers'];
  return <div className="flex flex-col gap-gutter-lg">
    <header><p className="text-label-sm uppercase text-light-outline dark:text-dark-outline">Spatial UI · Mandato Prime</p><h1 className="font-headline text-display-lg mt-2">Biblioteca de componentes</h1><p className="text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant mt-2">Fundamentos, variantes e estados para revisão visual.</p></header>
    <nav aria-label="Catálogos do design system" className="flex flex-wrap gap-2">{tabs.map(name => <Button key={name} variant={tab === name ? 'primary' : 'secondary'} aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</Button>)}</nav>
    {tab === tabs[0] && <><Card title="Cores sincronizadas"><div className="grid sm:grid-cols-3 gap-gutter-md">{[['Primary','bg-light-primary dark:bg-dark-primary','#0A2A72 / #A6C5FF'],['Secondary','bg-light-secondary dark:bg-dark-secondary','#047857 / #38D6A2'],['Tertiary','bg-light-tertiary dark:bg-dark-tertiary','#F59E0B / #FFD817'],['Error','bg-light-error dark:bg-dark-error','#DC2626 / #FF7189'],['Surface','bg-light-surface dark:bg-dark-surface','#FFFFFF / #0D172B'],['Background','bg-light-background dark:bg-dark-background','#EDF3F8 / #070B16']].map(([name,cls,code]) => <div key={name}><div className={`h-20 rounded atomic-border ${cls}`}/><strong className="block text-title-md mt-2">{name}</strong><code className="text-mono-sm font-mono">{code}</code></div>)}</div></Card><Card title="Escala tipográfica"><p className="font-headline text-display-lg">Plus Jakarta Sans</p><p className="font-headline text-headline-lg mt-4">Títulos com hierarquia e precisão</p><p className="font-headline text-headline-md mt-4">Resumo executivo do mandato</p><p className="font-body text-body-md mt-4">Inter · Interface, formulários e tabelas de dados.</p><p className="font-mono text-mono-sm mt-4">Source Code Pro · RP6-2026-40820014</p><p className="font-body text-title-md tabular-nums mt-4">R$ 1.450.000,00</p></Card></>}
    {tab === tabs[1] && <Card title="Átomos e moléculas"><div className="flex flex-wrap gap-3"><span className="stitch-badge bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container">Pagamento publicado</span><span className="stitch-badge bg-light-tertiary-container text-light-on-tertiary-container dark:bg-dark-tertiary-container dark:text-dark-on-tertiary-container">Em revisão</span><span className="stitch-badge bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container">Pendência</span><span className="stitch-badge bg-light-primary-container text-light-on-primary-container dark:bg-dark-primary-container dark:text-dark-on-primary-container">Em acompanhamento</span></div><label className="block mt-6 text-label-lg">Buscar emenda<div className="flex gap-2 mt-2"><input className={fieldClass} placeholder="Nº da emenda, programa ou município…"/><Button variant="secondary" onClick={() => setNotice('Busca demonstrada no catálogo. Os dados serão conectados na etapa 3.')}><Icon name="search"/>Buscar</Button></div></label></Card>}
    {tab === tabs[2] && <Card title="Botões e estados"><div className="flex flex-wrap gap-3"><Button onClick={() => setNotice('Ação selecionada.')}><Icon name="download"/>Exportar PDF</Button><Button variant="secondary" onClick={() => setNotice('Retrato atualizado no catálogo.')}><Icon name="refresh"/>Atualizar retrato</Button><Button variant="quiet" onClick={() => setNotice('Seleção limpa.')}>Limpar</Button><Button disabled>Bloqueado</Button><Button disabled={busy} onClick={() => { setBusy(true); window.setTimeout(() => { setBusy(false); setNotice('Demonstração de carregamento concluída.'); }, 900); }}><span className={busy ? 'inline-flex stitch-loading' : 'inline-flex'}><Icon name={busy ? 'progress_activity' : 'sync'}/></span>{busy ? 'Sincronizando…' : 'Demonstrar carregamento'}</Button><DialogExample/></div><div className="flex gap-4 flex-wrap mt-6"><label className="flex gap-2 items-center"><input type="checkbox" className="stitch-check" defaultChecked/>Selecionado</label><label className="flex gap-2 items-center"><input type="checkbox" className="stitch-check"/>Disponível</label><label className="flex gap-2 items-center"><input type="checkbox" className="stitch-check" disabled/>Desativado</label><label className="flex gap-2 items-center"><input type="checkbox" role="switch" className="stitch-check"/>Receber alertas</label></div></Card>}
    {tab === tabs[3] && <Card title="Texto, valores e validação"><div className="grid md:grid-cols-2 gap-5"><label className="text-label-lg">Beneficiário<input className={fieldClass} placeholder="Ex.: Fundo Municipal de Saúde"/></label><label className="text-label-lg">Valor (R$)<input className={`${fieldClass} tabular-nums`} defaultValue="1.450.000,00" inputMode="decimal"/></label><label className="text-label-lg">CNPJ<input className={fieldClass} aria-invalid="true" aria-describedby="cnpj-error" defaultValue="12.345.678/0001"/><small id="cnpj-error" className="text-light-error dark:text-dark-error">Informe um CNPJ completo.</small></label><label className="text-label-lg">Código da fonte<input className={fieldClass} value="049182/2026" disabled/></label><label className="text-label-lg">Situação<select className={fieldClass}><option>Todas as situações</option><option>Em revisão</option><option>Revisada</option></select></label><label className="text-label-lg">Data<input className={fieldClass} type="date"/></label><label className="md:col-span-2 text-label-lg">Notas internas<textarea className={fieldClass} rows={4} placeholder="Adicione anotações de acompanhamento…"/></label><label className="text-label-lg">Simulação de cota · {range}%<input className="block w-full mt-3 accent-light-primary dark:accent-dark-primary" type="range" value={range} onChange={e => setRange(e.target.value)}/></label><label className="text-label-lg">Anexar documento<input className={fieldClass} type="file" accept=".pdf"/></label></div></Card>}
    {tab === tabs[4] && <><div className="grid md:grid-cols-2 gap-gutter-md"><Card title="Indicador executivo"><p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Empenhado</p><p className="font-headline text-display-lg tabular-nums mt-3">R$ 1.450.000</p><p className="text-body-sm mt-3">Exemplo de apresentação financeira</p></Card><Card title="Acompanhamento"><span className="stitch-badge bg-light-tertiary-container dark:bg-dark-tertiary-container">Em revisão</span><h3 className="font-headline text-headline-md my-4">Equipamentos de atenção básica</h3><p className="font-mono text-mono-sm">2026 · 40820014</p></Card></div><Card title="Detalhamento expansível"><details><summary className="cursor-pointer text-label-lg">Fontes e cobertura</summary><p className="text-body-md mt-4">Exemplo de painel interno expansível da biblioteca visual.</p></details></Card></>}
    {notice && <p role="status" className="text-body-md">{notice}</p>}
  </div>;
}

const testStore = createTestStore();
function TestDirectory({ permissions, tenantId, actorId, onDenied }: { permissions: readonly string[]; tenantId: string; actorId: string; onDenied: () => void }) {
  const [scenario, setScenario] = useState<'normal' | 'unavailable' | 'malformed' | 'denied'>('normal');
  const contractSource = useMemo(() => createStitchContractSource(import.meta.env.MODE.toUpperCase(), {
    test: createTestContractSource({
      permissions: scenario === 'denied' ? [] : permissions,
      tenantId, actorId,
      scenario: scenario === 'denied' ? 'normal' : scenario,
    }, testStore),
    live: firebaseContractSource,
  }), [scenario, permissions, tenantId, actorId]);
  const [items, setItems] = useState<Leader[]>([]);
  const [office, setOffice] = useState('');
  const [filter, setFilter] = useState('');
  const [cursor, setCursor] = useState<string | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [previous, setPrevious] = useState<Array<string | null>>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [operation, setOperation] = useState(() => crypto.randomUUID());
  const [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    contractSource.request('political', {
      version: 1, action: 'listLeaders', limit: 20, active: true,
      ...(filter ? { officeDeclared: filter } : {}),
      ...(cursor ? { afterId: cursor } : {}),
    }).then(result => {
      if (!page(result, validLeader) || result.total !== null || result.filterScope !== 'SCAN_WINDOW' || !Number.isInteger(result.scanned)) throw new Error('Resposta incompatível com C07');
      if (active) { setItems(result.items); setNext(result.nextAfterId); }
    }).catch((reason: unknown) => {
      if (active) {
        setItems([]); setNext(null);
        const denied = typeof reason === 'object' && reason !== null && 'code' in reason && reason.code === 'permission-denied';
        setError(denied ? 'Seu acesso ao diretório não está autorizado.' : 'Não foi possível carregar o diretório.');
        if (denied) onDenied();
      }
    })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [contractSource, filter, cursor, retry, onDenied]);
  return <><header className="mb-6"><p className="text-label-sm">Atuação Política</p><h1 className="font-headline text-display-lg mt-2">Carômetro</h1></header>
    <Card title="Pessoas do gabinete">
      <label className="block text-label-lg mb-4">Cenário TEST<select className={fieldClass} value={scenario} onChange={event => { setScenario(event.target.value as typeof scenario); setCursor(null); setPrevious([]); setMessage(''); }}><option value="normal">Dados disponíveis</option><option value="unavailable">Serviço indisponível</option><option value="malformed">Resposta incompatível</option><option value="denied">Acesso negado</option></select></label>
      <form className="flex flex-wrap items-end gap-3 mb-5" onSubmit={async event => {
        event.preventDefault();
        if (!name.trim() || saving) return;
        setSaving(true); setMessage('');
        try {
          const receipt = await contractSource.request('political', { version: 1, action: 'createLeader', operationId: operation, fields: { name: name.trim(), active: true } });
          if (!confirmedOperation(receipt, 'political', operation) || receipt.status !== 'completed') throw new Error('Cadastro não confirmado');
          setName(''); setOperation(crypto.randomUUID()); setCursor(null); setPrevious([]); setRetry(value => value + 1); setMessage('Pessoa cadastrada em TEST.');
        } catch (reason) { setMessage('Não foi possível confirmar o cadastro.'); if (typeof reason === 'object' && reason !== null && 'code' in reason && (reason.code === 'permission-denied' || reason.code === 'functions/permission-denied')) onDenied(); }
        finally { setSaving(false); }
      }}><label className="text-label-lg">Nome<input className={fieldClass} required maxLength={200} value={name} onChange={event => { setName(event.target.value); setOperation(crypto.randomUUID()); }} /></label><Button type="submit" disabled={saving || !name.trim() || !permissions.includes('politica.liderancas.write')}>Cadastrar pessoa</Button></form>
      {message && <p role="status" className="mb-4">{message}</p>}
      <form className="flex flex-wrap items-end gap-3 mb-5" onSubmit={event => { event.preventDefault(); setCursor(null); setPrevious([]); setFilter(office); }}>
        <label className="text-label-lg">Cargo declarado<select className={fieldClass} value={office} onChange={event => setOffice(event.target.value)}><option value="">Todos os cargos</option>{Object.entries(offices).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <Button type="submit">Aplicar filtro</Button>
      </form>
      {loading ? <p role="status">Carregando…</p> : error ? <div role="alert"><p>{error}</p><Button variant="secondary" onClick={() => setRetry(value => value + 1)}>Tentar novamente</Button></div> : items.length ? <ul className="space-y-4">{items.map(item => <li key={item.id}><strong>{item.name}</strong><p className="text-body-sm">{item.officeDeclared ? offices[item.officeDeclared] : 'Cargo não informado'} · {item.municipalityNameDeclared ?? 'Município não informado'}{item.uf ? `, ${item.uf}` : ''}</p></li>)}</ul> : <p>Nenhum registro nesta janela de consulta.</p>}
      <nav aria-label="Paginação do diretório" className="flex gap-2 mt-5"><Button variant="secondary" disabled={loading || previous.length === 0} onClick={() => { setCursor(previous.at(-1) ?? null); setPrevious(value => value.slice(0, -1)); }}>Anterior</Button><Button variant="secondary" disabled={loading || !next} onClick={() => { if (next) { setPrevious(value => [...value, cursor]); setCursor(next); } }}>Próxima</Button></nav>
    </Card></>;
}

function TestLogin({ theme, setTheme, scenario, setScenario, session, state }: { theme: string; setTheme: (theme: string) => void; scenario: AccessScenario; setScenario: (scenario: AccessScenario) => void; session: MandatoSession; state: MandatoSessionState }) {
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const busy = ['restoring-session', 'signing-in', 'resolving-access'].includes(state.phase);
  return <div className="grid lg:grid-cols-12 gap-gutter-lg max-w-5xl mx-auto py-gutter-xl">
    <div className="lg:col-span-7"><Card title="Entrar no Mandato Prime"><p className="text-body-sm mb-5">Acesse o espaço do seu gabinete.</p>
      <label className="block text-label-lg mb-4">Cenário TEST<select className={fieldClass} value={scenario} onChange={event => { setPassword(''); setScenario(event.target.value as AccessScenario); }}><option value="available">Acesso ao gabinete</option><option value="platform">Administrador da plataforma</option><option value="invited">Administrador convidado</option><option value="unbound">Conta sem gabinete</option><option value="tenant-unavailable">Gabinete indisponível</option><option value="credentials">Credenciais inválidas</option><option value="blocked">Acesso não liberado</option><option value="unavailable">Serviço indisponível</option><option value="incompatible">Resposta incompatível</option><option value="navigation-readonly">C02: apenas consulta</option><option value="navigation-empty">C02: sem destinos</option><option value="navigation-unavailable">C02: serviço indisponível</option><option value="navigation-denied">C02: acesso negado</option><option value="navigation-invalid">C02: resposta incompatível</option></select></label>
      {state.phase === 'ready-platform' ? <div role="status"><p>Acesso simulado de administrador da plataforma.</p><div className="flex gap-2 mt-4"><Button onClick={() => navigate('/plataforma')}>Abrir administração <Icon name="arrow_forward"/></Button><Button variant="secondary" onClick={() => void session.signOut()}>Sair</Button></div></div> : state.phase === 'ready-workspace' ? <div role="status"><p>Acesso simulado disponível para o gabinete.</p><div className="flex gap-2 mt-4"><Button onClick={() => navigate('/political/carometro')}>Abrir prévia do gabinete <Icon name="arrow_forward"/></Button><Button variant="secondary" onClick={() => void session.signOut()}>Sair</Button></div></div> :
       state.phase === 'blocked' || state.phase === 'unavailable' ? <div role="alert"><p>{state.message}</p><div className="flex gap-2 mt-4">{state.phase === 'unavailable' && state.uid && <Button onClick={() => session.retry()}>Tentar novamente</Button>}<Button variant="secondary" onClick={() => void session.signOut()}>Sair</Button></div></div> :
       <form className="grid gap-4" onSubmit={event => { event.preventDefault(); void session.signIn(email, password); setPassword(''); }} aria-busy={busy}><label className="text-label-lg">E-mail<input className={fieldClass} type="email" required autoComplete="username" disabled={busy} value={email} onChange={event => setEmail(event.target.value)}/></label><label className="text-label-lg">Senha<div className="flex gap-2 items-end"><input className={fieldClass} type={showPassword ? 'text' : 'password'} required autoComplete="current-password" disabled={busy} value={password} onChange={event => setPassword(event.target.value)}/><Button variant="secondary" type="button" aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'} aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}><Icon name={showPassword ? 'visibility_off' : 'visibility'}/></Button></div></label>{state.message && <p role="alert">{state.message}</p>}<Button type="submit" disabled={busy}>{busy ? 'Verificando acesso…' : 'Entrar no gabinete'}</Button></form>}
    </Card></div>
    <div className="lg:col-span-5"><Card title="Acesso ao gabinete"><p className="text-body-md">O acesso é vinculado ao gabinete autorizado.</p><p className="text-body-sm mt-4">Ambiente TEST: a entrada é simulada e não verifica credenciais reais.</p><Link className="block underline mt-4" to="/ativar-mandato">Ver ativação de convite em TEST</Link><Button variant="secondary" className="mt-4" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}><Icon name={theme === 'dark' ? 'light_mode' : 'dark_mode'}/>{theme === 'dark' ? 'Tema claro' : 'Tema escuro'}</Button></Card></div>
  </div>;
}

function Shell() {
  const location = useLocation();
  const navigate = useNavigate();
  const [theme, setTheme] = useState('light');
  const [scenario, setScenario] = useState<AccessScenario>('available');
  const testSession = useMemo(() => createTestAccessSession(scenario), [scenario]);
  const accessState = useSyncExternalStore(testSession.subscribe, testSession.getSnapshot);
  useEffect(() => { testSession.start(); return () => testSession.stop(); }, [testSession]);
  const [collapsed, setCollapsed] = useState(false);
  const [history, setHistory] = useState<Array<{path:string; title:string}>>([]);
  const [year, setYear] = useState(2026);
  const [dashboardRefresh, setDashboardRefresh] = useState<() => void>(() => {});
  const tenantId = accessState.phase === 'ready-workspace' ? accessState.access?.workspace?.tenantId ?? '' : '';
  const uid = accessState.phase === 'ready-workspace' ? accessState.uid : null;
  const navigation = useMemo(() => createStitchNavigationSession(createStitchNavigationSource(import.meta.env.MODE.toUpperCase(), scenario, tenantId), tenantId), [scenario, tenantId, uid]);
  const navigationState = useSyncExternalStore(navigation.subscribe, navigation.getSnapshot);
  const refreshNavigation = useCallback(() => { void navigation.refresh(); }, [navigation]);
  const permissions = useMemo(() => navigationState.context?.effectivePermissionIds ?? [], [navigationState.context]);
  useEffect(() => () => navigation.dispose(), [navigation]);
  useEffect(() => {
    if (!tenantId || !uid || accessState.phase !== 'ready-workspace') return;
    void navigation.refresh();
    const refresh = () => { if (document.visibilityState === 'visible') void navigation.refresh(); };
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener('focus', refresh); document.addEventListener('visibilitychange', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [navigation, tenantId, uid, accessState.phase, location.pathname]);
  const canonicalOfficeRoutes: Record<string, [string, string]> = { '/gabinete/equipe': ['office', 'equipe'], '/integracoes': ['office', 'integracoes'], '/meu-perfil': ['office', 'perfil'] };
  const [areaId, routePage] = canonicalOfficeRoutes[location.pathname] ?? location.pathname.split('/').filter(Boolean);
  const isBudgetArea = import.meta.env.MODE === 'test' && areaId === 'budget';
  const isBudgetConsultation = import.meta.env.MODE === 'test' && areaId === 'budget' && routePage === 'consulta';
  const isStitchBudgetPage = import.meta.env.MODE === 'test' && areaId === 'budget' && ['dashboard','consulta'].includes(routePage);
  const isBudgetDashboard = import.meta.env.MODE === 'test' && areaId === 'budget' && routePage === 'dashboard';
  useEffect(() => { if (isBudgetDashboard && year === 2024) setYear(2026); }, [isBudgetDashboard, year]);
  const isLibrary = location.pathname === '/' || location.pathname === '/design-system';
  const implementedDestinations: Record<string, string> = { 'office/equipe': 'office.team', 'office/integracoes': 'office.integrations', 'office/perfil': 'office.self', 'political/carometro': 'political.leaders', 'budget/dashboard': 'budget.dashboard', 'budget/posicao': 'budget.housePosition', 'budget/consulta': 'budget.amendments' };
  const permittedModules = import.meta.env.MODE === 'test' && !isLibrary ? modules.map(item => ({ ...item, pages: item.pages.filter(([id]) => navigationState.context?.destinationIds.includes(implementedDestinations[`${item.id}/${id}`])) })).filter(item => item.pages.length) : modules;
  const area = permittedModules.find(item => item.id === areaId) ?? permittedModules[0] ?? modules[2];
  const budgetModule = modules.find(item => item.id === 'budget')!;
  const sidebarPages = isStitchBudgetPage ? budgetModule.pages.filter(([id]) => stitchBudgetSidebarIds.includes(id)) : area.pages;
  const sidebarName = isStitchBudgetPage ? 'Orçamento & Emendas' : area.name;
  const integrationsAllowed = navigationState.context?.destinationIds.includes('office.integrations') && permissions.includes(requiredDestinationPermissions['office.integrations']);
  useEffect(() => { document.documentElement.classList.toggle('dark', theme === 'dark'); return () => document.documentElement.classList.remove('dark'); }, [theme]);
  if (import.meta.env.MODE === 'test' && location.pathname.startsWith('/captacao/')) return <StitchPublicIntake token={decodeURIComponent(location.pathname.slice('/captacao/'.length))}/>;
  if (import.meta.env.MODE === 'test' && location.pathname === '/ativar-mandato') return <div className="surface-texture min-h-screen p-px font-body text-light-on-background dark:text-dark-on-background"><div className="frosted-screen-container p-gutter-lg"><StitchTestActivation theme={theme} setTheme={setTheme}/></div></div>;
  if (import.meta.env.MODE === 'test' && (location.pathname === '/entrar' || (!isLibrary && !['ready-workspace', 'ready-platform'].includes(accessState.phase)))) return <div className="surface-texture min-h-screen p-px font-body text-light-on-background dark:text-dark-on-background"><div className="frosted-screen-container p-gutter-lg"><TestLogin theme={theme} setTheme={setTheme} scenario={scenario} setScenario={setScenario} session={testSession} state={accessState}/></div></div>;
  if (import.meta.env.MODE === 'test' && location.pathname === '/plataforma' && accessState.phase === 'ready-platform' && accessState.access?.platformAdmin && accessState.access.capabilities.includes('platform.enter')) return <StitchPlatformConsole theme={theme} setTheme={setTheme} onSignOut={() => { void testSession.signOut(); navigate('/entrar'); }}/>;
  if (import.meta.env.MODE === 'test' && !isLibrary && accessState.phase === 'ready-platform') return <div className="surface-texture min-h-screen p-gutter-lg text-light-on-background dark:text-dark-on-background"><div className="max-w-3xl mx-auto"><Card title={location.pathname === '/plataforma' ? 'Administração da plataforma' : 'Acesso ao gabinete'}><p>{location.pathname === '/plataforma' ? 'Acesso de plataforma confirmado em TEST. O console será implementado na próxima etapa.' : 'O administrador não possui um gabinete selecionado nesta sessão.'}</p><div className="flex gap-3 mt-4">{location.pathname !== '/plataforma' && <Button onClick={() => navigate('/plataforma')}>Administração da plataforma</Button>}<Button variant="secondary" onClick={() => { void testSession.signOut(); navigate('/entrar'); }}>Sair</Button></div></Card></div></div>;
  if (import.meta.env.MODE === 'test' && !isLibrary && accessState.phase === 'ready-workspace') {
    const destination = implementedDestinations[`${areaId}/${routePage}`];
    const destinationAllowed = !!destination && navigationState.context?.destinationIds.includes(destination) && permissions.includes(requiredDestinationPermissions[destination]);
    if (navigationState.phase !== 'ready' || !destinationAllowed) return <div className="surface-texture min-h-screen p-gutter-lg text-light-on-background dark:text-dark-on-background"><div className="max-w-3xl mx-auto"><Card title="Acesso ao gabinete">{navigationState.phase === 'loading' ? <p role="status">Verificando permissões…</p> : navigationState.phase === 'error' ? <div role="alert"><p>Não foi possível verificar as permissões. O acesso permanece fechado.</p><Button className="mt-4" onClick={() => void navigation.refresh()}>Tentar novamente</Button></div> : <div role="status"><p>{navigationState.context?.destinationIds.length ? 'Esta página não está disponível para este acesso ou ainda não foi implementada.' : 'Não há páginas disponíveis para este acesso.'}</p>{navigationState.context?.destinationIds.includes('political.leaders') && <Button className="mt-4" onClick={() => navigate('/political/carometro')}>Abrir Carômetro</Button>}</div>}<div className="flex gap-3 mt-4"><Link className="underline" to="/design-system">Biblioteca visual</Link><Button variant="quiet" onClick={() => { void testSession.signOut(); navigate('/entrar'); }}>Sair</Button></div></Card></div></div>;
  }
  const title = isLibrary ? 'Biblioteca de componentes' : area.pages.find(([id]) => id === routePage)?.[1] ?? eventPages.find(([id]) => id === routePage)?.[1] ?? 'Página em preparação';
  const go = (path: string) => {
    if (path === location.pathname) return;
    setHistory(items => [...items,{path:location.pathname,title}].slice(-20));
    navigate(path); window.scrollTo(0,0);
  };
  return <div className="surface-texture text-light-on-background dark:text-dark-on-background font-body min-h-screen p-px"><div className="frosted-screen-container flex flex-col">
    <header className="stitch-global sticky top-0 z-30 h-16 bg-light-surface/75 dark:bg-dark-surface/75 backdrop-blur-xl border-b border-light-outline-variant/80 dark:border-dark-outline-variant/80 px-gutter-md flex items-center justify-between gap-3">
      <Link to="/design-system" className="flex items-center gap-2 shrink-0"><span className="w-8 h-8 rounded prime-gradient text-light-on-primary dark:text-dark-on-primary flex items-center justify-center shadow-soft-btn"><Icon name="account_balance"/></span><span><strong className="font-headline text-title-md block leading-none">Mandato Prime</strong><small className="text-label-sm text-light-outline dark:text-dark-outline block mt-1">Gestão Parlamentar</small></span></Link>
      <nav aria-label="Macroáreas" className="stitch-macros flex gap-1">{permittedModules.flatMap(item => [isBudgetArea && item.id === 'budget' ? <button key="legislative-unavailable" disabled title="Legislativo — indisponível nesta etapa" aria-label="Legislativo — indisponível nesta etapa" className="px-2.5 py-1.5 rounded text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Legislativo</button> : null, <button key={item.id} onClick={() => go(`/${item.id}/${item.pages[0][0]}`)} aria-current={!isLibrary && item.id === area.id ? 'page' : undefined} className={`px-2.5 py-1.5 rounded text-body-sm ${!isLibrary && item.id === area.id ? 'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container' : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-variant dark:hover:bg-dark-surface-variant'}`}>{item.name}</button>])}</nav>
      <div className="flex items-center gap-2"><span className="stitch-badge bg-light-tertiary-container text-light-on-tertiary-container dark:bg-dark-tertiary-container dark:text-dark-on-tertiary-container">Beta <time dateTime={buildTime.toISOString()}>{buildTime.toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'})}</time></span>{isBudgetArea && <button type="button" disabled className="stitch-icon-button" aria-label="Notificações indisponíveis nesta prévia" title="Notificações indisponíveis nesta prévia"><Icon name="notifications"/></button>}<button className="stitch-icon-button" aria-label={theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}><Icon name={theme === 'dark' ? 'light_mode' : 'dark_mode'}/></button><span className="stitch-identity text-label-lg">{tenantId ? getTestOfficeLabel(tenantId) : 'Mandato Prime'}</span>{import.meta.env.MODE === 'test' && accessState.phase === 'ready-workspace' && <Button variant="quiet" onClick={() => { void testSession.signOut(); navigate('/entrar'); }}>Sair</Button>}</div>
    </header>
    <div className="flex flex-wrap justify-between gap-3 px-gutter-md py-2.5 bg-light-surface/75 dark:bg-dark-surface/75 border-b border-light-outline-variant dark:border-dark-outline-variant">
      <div className="flex items-center gap-2 text-body-sm"><button className="stitch-icon-button" disabled={!history.length} aria-label="Voltar" onClick={() => { const previous = history.at(-1); if (previous) { setHistory(items => items.slice(0,-1)); navigate(previous.path); } }}><Icon name="arrow_back"/></button><span>{isLibrary ? 'Design system' : area.name}</span><Icon name="chevron_right"/><strong>{title}</strong></div>
      <div className="flex items-center gap-2">{!isBudgetConsultation && <div className="flex p-1 rounded bg-light-surface-variant dark:bg-dark-surface-variant border border-light-outline-variant dark:border-dark-outline-variant">{(isBudgetDashboard ? [2025,2026] : [2024,2025,2026]).map(value => <button key={value} aria-pressed={year === value} onClick={() => setYear(value)} className={`px-2.5 py-1 rounded-sm text-label-sm tabular-nums ${year === value ? 'bg-light-surface dark:bg-dark-surface text-light-primary dark:text-dark-primary shadow-soft-btn' : ''}`}>{value}</button>)}</div>}{isBudgetDashboard ? <><Button variant="secondary" onClick={dashboardRefresh}><Icon name="refresh"/>Atualizar</Button><Button onClick={() => window.dispatchEvent(new Event('mandato-budget-pdf-preview'))}><Icon name="picture_as_pdf"/>Prévia &amp; PDF</Button></> : isBudgetConsultation ? <><Button variant="secondary" onClick={() => window.dispatchEvent(new Event('mandato-consultation-refresh'))}><Icon name="refresh"/>Atualizar</Button><Button onClick={() => window.dispatchEvent(new Event('mandato-consultation-pdf'))}><Icon name="picture_as_pdf"/>Exportar PDF</Button></> : <Button variant="secondary" onClick={() => go('/design-system')}><Icon name="palette"/>Componentes</Button>}</div>
    </div>
    {history.length > 0 && <nav aria-label="Histórico de navegação" className="flex flex-wrap gap-3 px-gutter-md py-2 text-body-sm">{history.slice(-3).map((item,index) => <button key={`${item.path}-${index}`} onClick={() => go(item.path)} className="text-light-primary dark:text-dark-primary hover:underline">{item.title}</button>)}</nav>}
    <div className="stitch-workspace flex-1 flex items-start gap-gutter-md p-gutter-md">
      <aside className={`stitch-sidebar ${collapsed ? 'is-collapsed' : ''} ${isStitchBudgetPage ? 'flex flex-col' : ''} rounded-lg bg-light-surface/75 dark:bg-dark-surface/75 backdrop-blur-xl shadow-soft-premium atomic-border p-3`}>
        <div className="flex justify-between items-center px-2 py-2 mb-1"><span className="stitch-side-label text-label-sm uppercase text-light-outline dark:text-dark-outline">{sidebarName}</span><button className="stitch-icon-button" aria-label={collapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'} onClick={() => setCollapsed(!collapsed)}><Icon name={collapsed ? 'chevron_right' : 'chevron_left'}/></button></div>
        <nav aria-label="Páginas do módulo">{sidebarPages.map(([id,label,icon]) => { const destination = implementedDestinations[`budget/${id}`]; const allowed = !!destination && navigationState.context?.destinationIds.includes(destination) && permissions.includes(requiredDestinationPermissions[destination]); const disabled = isStitchBudgetPage && !allowed; const path = area.id === 'office' ? { equipe: '/gabinete/equipe', integracoes: '/integracoes', perfil: '/meu-perfil' }[id] ?? `/office/${id}` : `/${isStitchBudgetPage ? 'budget' : area.id}/${id}`; return <div key={id}><button disabled={disabled} className={`stitch-nav-item ${!isLibrary && routePage === id ? 'is-selected' : ''}`} title={disabled ? `${label} — indisponível nesta etapa` : collapsed ? label : undefined} aria-label={disabled ? `${label} — indisponível nesta etapa` : label} onClick={() => { if (!disabled) go(path); }} aria-current={!isLibrary && routePage === id ? 'page' : undefined}><Icon name={icon}/><span className="stitch-side-label">{label}</span></button>{area.id === 'political' && id === 'eventos' && <div className="stitch-subnav" inert={collapsed}><div className="pl-5 border-l border-light-outline-variant dark:border-dark-outline-variant ml-4">{eventPages.map(([eventId,eventLabel,eventIcon]) => <button className={`stitch-nav-item ${routePage === eventId ? 'is-selected' : ''}`} key={eventId} onClick={() => go(`/political/${eventId}`)}><Icon name={eventIcon}/><span className="stitch-side-label">{eventLabel}</span></button>)}</div></div>}</div>; })}</nav>
        {isStitchBudgetPage && <div className="mt-auto pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant"><button disabled={!integrationsAllowed} className="stitch-nav-item" title={integrationsAllowed ? undefined : 'Certificado A1 & APIs — indisponível nesta etapa'} aria-label={integrationsAllowed ? 'Certificado A1 & APIs' : 'Certificado A1 & APIs — indisponível nesta etapa'} onClick={() => { if (integrationsAllowed) go('/integracoes'); }}><Icon name="settings"/><span className="stitch-side-label">Certificado A1 &amp; APIs</span></button></div>}
        {!isStitchBudgetPage && <Button variant="quiet" className="mt-5 w-full" onClick={() => go('/design-system')}><Icon name="palette"/><span className="stitch-side-label">Design system</span></Button>}
      </aside>
      <main key={location.pathname} className="stitch-main stitch-page-enter flex-1 min-w-0 p-gutter-lg">{isLibrary ? <Library/> : area.id === 'political' && routePage === 'carometro' && import.meta.env.MODE === 'test' ? <TestDirectory permissions={permissions} tenantId={tenantId} actorId={uid ?? ''} onDenied={navigation.refresh}/> : area.id === 'office' && routePage === 'equipe' && import.meta.env.MODE === 'test' ? <StitchTeamPage tenantId={tenantId} actorUid={uid ?? ''} permissions={permissions} onDenied={navigation.refresh}/> : area.id === 'office' && routePage === 'integracoes' && import.meta.env.MODE === 'test' ? <StitchIntegrationsPage tenantId={tenantId} actorUid={uid ?? ''} permissions={permissions} onDenied={navigation.refresh}/> : area.id === 'office' && routePage === 'perfil' && import.meta.env.MODE === 'test' ? <StitchSelfPage tenantId={tenantId} actorUid={uid ?? ''} permissions={permissions} onDenied={navigation.refresh}/> : area.id === 'budget' && routePage === 'dashboard' && import.meta.env.MODE === 'test' ? <StitchBudgetDashboard uid={uid ?? ''} tenantId={tenantId} permissions={permissions} year={year} onDenied={refreshNavigation} registerRefresh={setDashboardRefresh}/> : area.id === 'budget' && routePage === 'posicao' && import.meta.env.MODE === 'test' ? <StitchHousePosition onDenied={refreshNavigation}/> : area.id === 'budget' && routePage === 'consulta' && import.meta.env.MODE === 'test' ? <StitchAmendmentsConsultation/> : <><header className="mb-6"><p className="text-label-sm text-light-outline dark:text-dark-outline">{area.name}</p><h1 className="font-headline text-display-lg mt-2">{title}</h1></header><section className="stitch-panel min-h-80 rounded-lg border-2 border-dashed border-light-outline-variant dark:border-dark-outline-variant bg-light-surface/50 dark:bg-dark-surface/40 p-gutter-xl flex flex-col items-center justify-center text-center gap-4"><Icon name="web_asset"/><h2 className="font-headline text-headline-md">Slot de conteúdo da página</h2><p className="text-body-md">A integração desta tela será entregue na etapa do módulo.</p><Button variant="secondary" onClick={() => go('/design-system')}>Revisar componentes</Button></section></>}</main>
    </div>
  </div></div>;
}
createRoot(document.getElementById('stitch-shell-root')!).render(<HashRouter><Shell/></HashRouter>);
