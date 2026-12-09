import { PermissionsPreview } from '../app/governance/permissions-preview';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowDownToLine, Bell, Building2, ChevronLeft, LockKeyhole, Moon, RefreshCw, ShieldCheck, Sun, UsersRound } from 'lucide-react';
import '../components/prime/tokens.css';
import '../app/mandate-soft-premium.css';
import './governance-preview.css';

function Preview() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => localStorage.getItem('mandato-prime-theme') === 'dark' ? 'dark' : 'light');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  function changeTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    localStorage.setItem('mandato-prime-theme', next);
  }
  return <main className="mp-theme mp-governance-preview" data-mp-theme={theme}>
    <header className="mp-gov-topbar">
      <a className="mp-gov-brand" href="/governance-preview.html"><span><Building2 size={19} /></span><span><strong>Mandato Prime</strong><small>Gestão parlamentar</small></span></a>
      <nav className="mp-gov-macros" aria-label="Macroáreas"><button type="button" aria-current="page">Gestão do Gabinete</button><button type="button" disabled>Legislativo</button><button type="button" disabled>Orçamento</button><a href="/political-preview.html">Atuação Política</a></nav>
      <div className="mp-gov-account"><button type="button" disabled aria-label="Notificações indisponíveis"><Bell size={17} /></button><button type="button" onClick={changeTheme} aria-label={theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'}>{theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}</button><span><b>EV</b><span><strong>Elena Vance</strong><small>Conta de demonstração</small></span></span></div>
    </header>
    <div className="mp-gov-context"><div><i /><strong>Gestão do Gabinete</strong><span>/</span><span>Equipe e permissões</span><small>Prévia local · sintética</small></div><div className="mp-gov-context-actions"><div className="mp-gov-years"><button>2024</button><button>2025</button><button aria-pressed="true">2026</button></div><button className="mp-gov-secondary" onClick={() => window.location.reload()}><RefreshCw size={15} />Atualizar</button><button className="mp-gov-primary" disabled title="Exportação disponível quando a integração real estiver ativa"><ArrowDownToLine size={15} />Exportar PDF</button></div></div>
    <div className={`mp-gov-body${sidebarCollapsed ? ' is-collapsed' : ''}`}>
      <aside className="mp-gov-sidebar"><div className="mp-gov-sidebar-head"><strong>{!sidebarCollapsed && 'Gestão do Gabinete'}</strong><button onClick={() => setSidebarCollapsed(value => !value)} aria-label={sidebarCollapsed ? 'Expandir menu' : 'Recolher menu'}><ChevronLeft size={17} /></button></div><button className="is-active"><ShieldCheck size={17} />{!sidebarCollapsed && 'Equipe e permissões'}</button><button disabled><UsersRound size={17} />{!sidebarCollapsed && 'Meu perfil & QR'}</button><button disabled><Building2 size={17} />{!sidebarCollapsed && 'Notas & pagamentos'}</button><button disabled><Building2 size={17} />{!sidebarCollapsed && 'Contratações & ativos'}</button><div className="mp-gov-divider" /><button disabled><Building2 size={17} />{!sidebarCollapsed && 'Painel orçamentário'}</button><button disabled><LockKeyhole size={17} />{!sidebarCollapsed && 'Certificado A1 & APIs'}</button><div className="mp-gov-sidebar-foot"><b>EV</b>{!sidebarCollapsed && <span><strong>Elena Vance</strong><small>Gabinete demonstrativo</small></span>}</div></aside>
      <section className="mp-gov-main">
        <PermissionsPreview/>
      </section>
    </div>
  </main>;
}

createRoot(document.getElementById('governance-preview-root')!).render(<Preview />);
