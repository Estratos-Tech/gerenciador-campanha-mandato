import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Activity,
  ArrowDownToLine,
  Bell,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  FileText,
  LayoutDashboard,
  LockKeyhole,
  Moon,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sun,
  UsersRound,
} from "lucide-react";
import "./team-permissions-test-page.css";

type AccessProfile = {
  id: string;
  name: string;
  kind: "system" | "custom";
  permissionIds: string[];
};

type Permission = { id: string; label: string; description: string; delegable?: boolean };
type PermissionGroup = { id: string; label: string; permissions: Permission[] };

const permissionGroups: PermissionGroup[] = [
  {
    id: "office",
    label: "Gestão do Gabinete",
    permissions: [
      { id: "gabinete.equipe.read", label: "Consultar equipe", description: "Ver membros do próprio gabinete." },
      { id: "gabinete.equipe.invite", label: "Convidar equipe", description: "Enviar convite com perfis delegáveis." },
      { id: "gabinete.equipe.update", label: "Atualizar equipe", description: "Editar atribuições permitidas." },
      { id: "gabinete.equipe.deactivate", label: "Gerenciar atividade de membros", description: "Desativar membros sem apagar histórico." },
      { id: "gabinete.perfis.assign", label: "Atribuir perfis", description: "Atribuir apenas permissões que pode delegar." },
      { id: "gabinete.perfis.read", label: "Consultar perfis", description: "Ver perfis e ações registradas." },
      { id: "gabinete.perfis.create", label: "Criar perfis", description: "Criar perfis personalizados." },
      { id: "gabinete.perfis.update", label: "Editar perfis", description: "Atualizar os grants de perfis permitidos." },
      { id: "gabinete.perfis.archive", label: "Arquivar perfis", description: "Arquivar perfis sem membros ou convites ativos." },
      { id: "gabinete.onboarding.read", label: "Consultar onboarding", description: "Ver a prontidão de implantação." },
      { id: "gabinete.onboarding.update", label: "Atualizar onboarding", description: "Editar informações permitidas da implantação." },
      { id: "gabinete.onboarding.complete", label: "Concluir onboarding", description: "Concluir a implantação quando todos os requisitos forem atendidos." },
      { id: "gabinete.integracoes.read", label: "Consultar integrações", description: "Ver estado e saúde das fontes." },
      { id: "gabinete.integracoes.manage", label: "Configurar integrações", description: "Administrar conexões permitidas." },
      { id: "gabinete.perfil.self.read", label: "Consultar o próprio perfil", description: "Ver os próprios dados de acesso.", delegable: false },
      { id: "gabinete.perfil.self.update", label: "Atualizar o próprio perfil", description: "Editar somente preferências pessoais.", delegable: false },
    ],
  },
  {
    id: "legislative",
    label: "Legislativo",
    permissions: [
      { id: "legislativo.proposicoes.read", label: "Consultar produção legislativa", description: "Ler proposições oficiais." },
      { id: "legislativo.minutas.write", label: "Gerenciar minutas", description: "Criar e editar minutas internas." },
      { id: "legislativo.monitores.manage", label: "Gerenciar monitores", description: "Configurar monitoramento por tema." },
    ],
  },
  {
    id: "budget",
    label: "Orçamento",
    permissions: [
      { id: "orcamento.emendas.read", label: "Consultar emendas", description: "Ler dados de emendas autorizados." },
      { id: "orcamento.registros.write", label: "Gerenciar registros internos", description: "Criar e editar registros do gabinete." },
      { id: "orcamento.relatorios.export", label: "Exportar relatórios", description: "Gerar relatórios permitidos." },
    ],
  },
  {
    id: "political",
    label: "Atuação Política",
    permissions: [
      { id: "politica.liderancas.read", label: "Consultar lideranças", description: "Ler o diretório autorizado." },
      { id: "politica.liderancas.write", label: "Gerenciar lideranças", description: "Criar e atualizar lideranças." },
      { id: "politica.eventos.read", label: "Consultar eventos", description: "Ver agenda e eventos permitidos." },
      { id: "politica.eventos.write", label: "Gerenciar eventos", description: "Criar e editar eventos autorizados." },
      { id: "politica.recepcao.read", label: "Consultar recepção", description: "Ver a projeção mínima de recepção." },
      { id: "politica.atendimentos.create", label: "Registrar atendimento", description: "Criar um atendimento permitido." },
      { id: "politica.segmentos.read", label: "Consultar segmentos", description: "Ver segmentos autorizados." },
      { id: "politica.comunicacao.send", label: "Preparar comunicação autorizada", description: "Acessar ações de comunicação permitidas." },
    ],
  },
];

const previewProfiles: AccessProfile[] = [
  {
    id: "gestor_gabinete",
    name: "Gestor do Gabinete",
    kind: "system",
    permissionIds: ["gabinete.equipe.read", "gabinete.equipe.invite", "gabinete.equipe.update", "gabinete.equipe.deactivate", "gabinete.perfis.assign", "gabinete.perfis.read", "gabinete.perfis.create", "gabinete.perfis.update", "gabinete.perfis.archive", "gabinete.onboarding.read", "gabinete.onboarding.update", "gabinete.onboarding.complete", "gabinete.integracoes.read", "gabinete.integracoes.manage", "gabinete.perfil.self.read", "gabinete.perfil.self.update"],
  },
  {
    id: "custom-chief",
    name: "Chefia de Gabinete",
    kind: "custom",
    permissionIds: ["gabinete.equipe.read", "gabinete.equipe.invite", "gabinete.equipe.update", "gabinete.perfis.assign", "gabinete.integracoes.read", "legislativo.proposicoes.read", "orcamento.emendas.read", "politica.liderancas.read", "politica.eventos.read"],
  },
  {
    id: "custom-budget",
    name: "Assessor Orçamentário",
    kind: "custom",
    permissionIds: ["gabinete.perfil.self.read", "gabinete.perfil.self.update", "orcamento.emendas.read", "orcamento.registros.write", "orcamento.relatorios.export"],
  },
  {
    id: "custom-reception",
    name: "Recepção e Eventos",
    kind: "custom",
    permissionIds: ["gabinete.perfil.self.read", "gabinete.perfil.self.update", "politica.recepcao.read", "politica.atendimentos.create", "politica.eventos.read"],
  },
];

const previewMembers = [
  { id: "member-1", initials: "EV", name: "Elena Vance", email: "elena.exemplo@gabinete.demo", profileIds: ["gestor_gabinete"], complexity: "Completa" },
  { id: "member-2", initials: "CM", name: "Carlos Mendes", email: "carlos.exemplo@gabinete.demo", profileIds: ["custom-budget", "custom-reception"], complexity: "Completa" },
  { id: "member-3", initials: "JR", name: "Juliana Rocha", email: "juliana.exemplo@gabinete.demo", profileIds: ["custom-reception"], complexity: "Enxuta" },
];

function roleLabel(profile: AccessProfile) {
  return profile.kind === "system" ? "Sistema protegido" : "Perfil personalizado";
}

export default function TeamPermissionsTestPage() {
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      const stored = localStorage.getItem("mandato-prime-theme") || localStorage.getItem("gc-theme");
      return stored === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });
  const [profiles, setProfiles] = useState(previewProfiles);
  const [selectedId, setSelectedId] = useState("custom-budget");
  const [tab, setTab] = useState<"profiles" | "members">("profiles");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [notice, setNotice] = useState("Prévia visual: dados fictícios; nenhuma alteração é enviada ao backend.");
  const [draftName, setDraftName] = useState("Assessor Orçamentário");
  const [draftPermissions, setDraftPermissions] = useState<string[]>(previewProfiles[2].permissionIds);

  useEffect(() => {
    const root = document.documentElement;
    const previousMode = root.dataset.systemMode;
    const previousDark = root.classList.contains("dark");
    root.dataset.systemMode = "mandate";
    root.classList.toggle("dark", theme === "dark");
    return () => {
      if (previousMode) root.dataset.systemMode = previousMode;
      else delete root.dataset.systemMode;
      root.classList.toggle("dark", previousDark);
    };
  }, [theme]);

  const selected = profiles.find((profile) => profile.id === selectedId) ?? profiles[0];
  const permissionCount = useMemo(() => new Set(draftPermissions).size, [draftPermissions]);
  const selectedProfileName = (id: string) => profiles.find((profile) => profile.id === id)?.name ?? "Perfil indisponível";

  function selectProfile(profile: AccessProfile) {
    setSelectedId(profile.id);
    setDraftName(profile.name);
    setDraftPermissions(profile.permissionIds);
  }

  function togglePermission(id: string) {
    if (selected?.kind === "system") return;
    setDraftPermissions((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  function createProfile() {
    const profile = { id: `custom-${Date.now()}`, name: "Novo perfil personalizado", kind: "custom" as const, permissionIds: [] };
    setProfiles((current) => [...current, profile]);
    selectProfile(profile);
    setNotice("Perfil de exemplo criado localmente. Ainda não foi salvo no sistema.");
    setTab("profiles");
  }

  function saveProfile() {
    if (selected.kind === "system") return;
    const cleanName = draftName.trim() || "Novo perfil personalizado";
    setProfiles((current) => current.map((profile) => profile.id === selected.id
      ? { ...profile, name: cleanName, permissionIds: draftPermissions }
      : profile));
    setNotice("Prévia atualizada localmente. Nenhuma alteração foi enviada ao backend.");
  }

  function changeTheme(next: "light" | "dark") {
    setTheme(next);
    try { localStorage.setItem("mandato-prime-theme", next); } catch { /* visual preference only */ }
  }

  return (
    <main className="mp-theme mp-team-test" data-mp-theme={theme}>
      <div className="mp-team-test-frame">
        <header className="mp-team-test-topbar">
          <div className="mp-team-test-branding">
            <span className="mp-team-test-mark"><Building2 aria-hidden="true" /></span>
            <span><strong>Mandato Prime</strong><small>Gestão Parlamentar</small></span>
          </div>
          <nav className="mp-team-test-macros" aria-label="Macroáreas">
            <button type="button" aria-current="page">Gestão do Gabinete</button>
            <button type="button" disabled>Legislativo</button>
            <button type="button" disabled>Orçamento</button>
            <a href="/political-preview.html">Atuação Política</a>
          </nav>
          <div className="mp-team-test-account">
            <Button type="button" variant="outline" size="icon" className="mp-team-test-icon-button" aria-label="Notificações indisponíveis na prévia" disabled><Bell aria-hidden="true" /><span>7</span></Button>
            <Button type="button" variant="outline" size="icon" className="mp-team-test-icon-button" aria-label={theme === "dark" ? "Usar tema claro" : "Usar tema azul escuro"} onClick={() => changeTheme(theme === "dark" ? "light" : "dark")}>
              {theme === "dark" ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
            </Button>
            <span className="mp-team-test-user"><b>EV</b><span><strong>Elena Vance</strong><small>Conta de demonstração</small></span></span>
          </div>
        </header>

        <div className="mp-team-test-context">
          <div><span className="mp-team-test-dot" /><strong>Gestão do Gabinete</strong><span className="mp-team-test-separator">/</span><span>Equipe e permissões</span><span className="mp-team-test-preview-pill">Prévia local · sintética</span></div>
          <div className="mp-team-test-context-actions">
            <div className="mp-team-test-years" aria-label="Exercício"><button type="button">2024</button><button type="button">2025</button><button type="button" aria-pressed="true">2026</button></div>
            <Button type="button" variant="outline" className="mp-team-test-secondary" onClick={() => setNotice("Prévia local atualizada.")}><RefreshCw aria-hidden="true" />Atualizar</Button>
            <Button type="button" className="mp-team-test-primary" disabled title="Exportação disponível quando a integração real estiver ativa"><ArrowDownToLine aria-hidden="true" />Exportar PDF</Button>
          </div>
        </div>

        <div className={`mp-team-test-body${sidebarCollapsed ? " is-collapsed" : ""}`}>
          <aside className="mp-team-test-sidebar" aria-label="Navegação da Gestão do Gabinete">
            <div className="mp-team-test-side-title"><span>{!sidebarCollapsed && "Gestão do Gabinete"}</span><Button type="button" variant="ghost" size="icon-sm" aria-label={sidebarCollapsed ? "Expandir menu" : "Recolher menu"} onClick={() => setSidebarCollapsed((value) => !value)}>{sidebarCollapsed ? <ChevronRight aria-hidden="true" /> : <ChevronLeft aria-hidden="true" />}</Button></div>
            <button type="button" className="is-active"><ShieldCheck aria-hidden="true" />{!sidebarCollapsed && <span>Equipe e permissões</span>}</button>
            <button type="button" disabled><UsersRound aria-hidden="true" />{!sidebarCollapsed && <span>Meu perfil</span>}</button>
            <button type="button" disabled><FileText aria-hidden="true" />{!sidebarCollapsed && <span>Notas e pagamentos</span>}</button>
            <button type="button" disabled><LayoutDashboard aria-hidden="true" />{!sidebarCollapsed && <span>Contratações e ativos</span>}</button>
            <div className="mp-team-test-side-divider" />
            <button type="button" disabled><Activity aria-hidden="true" />{!sidebarCollapsed && <span>Painel orçamentário</span>}</button>
            <div className="mp-team-test-side-bottom"><button type="button" disabled><CircleHelp aria-hidden="true" />{!sidebarCollapsed && <span>Ajuda</span>}</button></div>
          </aside>

          <section className="mp-team-test-main">
            <div className="mp-team-test-page-heading">
              <div><span className="mp-team-test-eyebrow">Acesso e responsabilidades</span><h1>Gestão de equipe e permissões</h1><p>Crie perfis com nomes livres e defina permissões por ação. Os perfis atribuídos a cada integrante combinam suas permissões.</p></div>
              <div className="mp-team-test-heading-actions">
                <Button type="button" variant="outline" className="mp-team-test-secondary" onClick={() => setNotice("O convite é apenas uma ação ilustrativa nesta prévia.")}><UsersRound aria-hidden="true" />Convidar integrante</Button>
                <Button type="button" className="mp-team-test-primary" onClick={createProfile}><Plus aria-hidden="true" />Novo perfil</Button>
              </div>
            </div>

            <div className="mp-team-test-tabs-row">
              <div className="mp-team-test-tabs" role="tablist" aria-label="Visões de acesso">
                <button type="button" role="tab" aria-selected={tab === "profiles"} onClick={() => setTab("profiles")}>Perfis e permissões <span>{profiles.length}</span></button>
                <button type="button" role="tab" aria-selected={tab === "members"} onClick={() => setTab("members")}>Integrantes <span>{previewMembers.length}</span></button>
              </div>
              <span className="mp-team-test-rule"><UsersRound aria-hidden="true" />Permissões efetivas = união dos perfis ativos</span>
            </div>

            {notice && <p className="mp-team-test-notice" role="status">{notice}</p>}

            {tab === "profiles" ? (
              <div className="mp-team-test-profile-layout">
                <section className="mp-team-test-profile-list" aria-label="Perfis do gabinete">
                  <div className="mp-team-test-list-heading"><span>Perfis do gabinete</span><span>{profiles.length} perfis de exemplo</span></div>
                  {profiles.map((profile) => <button type="button" key={profile.id} className={`mp-team-test-profile-card${selectedId === profile.id ? " is-selected" : ""}`} onClick={() => selectProfile(profile)}>
                    <span className="mp-team-test-profile-meta"><Badge variant={profile.kind === "system" ? "secondary" : "outline"} className={`mp-team-test-kind${profile.kind === "system" ? " is-system" : ""}`}>{roleLabel(profile)}</Badge><span>{previewMembers.filter((member) => member.profileIds.includes(profile.id)).length} integrantes</span></span>
                    <strong>{profile.name}</strong>
                    <span className="mp-team-test-card-description">{profile.kind === "system" ? "Perfil protegido, preserva a administração do gabinete." : `${profile.permissionIds.length} permissões ativas neste exemplo.`}</span>
                    <span className="mp-team-test-profile-foot"><span>Permissões: {profile.permissionIds.length}</span><span>{profile.kind === "system" ? <><LockKeyhole aria-hidden="true" />Protegido</> : "Personalizável"}</span></span>
                  </button>)}
                </section>

                <section className="mp-team-test-editor" aria-label="Editor do perfil selecionado">
                  <Card className="mp-team-test-panel p-0 gap-0">
                    <div className="mp-team-test-panel-heading"><span className="mp-team-test-panel-icon"><ShieldCheck aria-hidden="true" /></span><div><h2>{selected.kind === "system" ? selected.name : draftName || "Perfil sem nome"}</h2><p>{selected.kind === "system" ? "Perfil de sistema protegido" : "Nome livre · permissões organizadas por área"}</p></div><span className="mp-team-test-status">{selected.kind === "system" ? "Somente leitura" : "Rascunho local"}</span></div>
                    <div className="mp-team-test-profile-form"><label>Nome do perfil<Input aria-label="Nome do perfil" value={selected.kind === "system" ? selected.name : draftName} disabled={selected.kind === "system"} maxLength={80} onChange={(event) => setDraftName(event.target.value)} /></label><div><span className="mp-team-test-label">Permissões selecionadas</span><strong>{selected.kind === "system" ? selected.permissionIds.length : permissionCount}</strong><small>A ausência de uma permissão nega a ação correspondente.</small></div></div>
                    <div className="mp-team-test-panel-actions"><span>{selected.kind === "system" ? "Perfis de sistema não podem ser editados." : "Alterações ficam apenas nesta prévia."}</span><Button type="button" className="mp-team-test-primary" disabled={selected.kind === "system"} onClick={saveProfile}><Check aria-hidden="true" />Salvar na prévia</Button></div>
                  </Card>

                  <Card className="mp-team-test-panel mp-team-test-matrix-panel p-0 gap-0">
                    <div className="mp-team-test-panel-heading is-bordered"><div><h2>Matriz de permissões por área</h2><p>Selecione ações específicas; cada linha corresponde a uma capacidade do catálogo C02.</p></div><span className="mp-team-test-status">Ações conhecidas</span></div>
                    {permissionGroups.map((group) => <fieldset className="mp-team-test-permission-group" key={group.id}>
                      <legend>{group.label}<span>{group.permissions.filter((permission) => draftPermissions.includes(permission.id)).length} selecionadas</span></legend>
                      <div className="mp-team-test-permission-list">{group.permissions.map((permission) => {
                        const checked = selected.kind === "system" ? selected.permissionIds.includes(permission.id) : draftPermissions.includes(permission.id);
                        const disabled = selected.kind === "system" || permission.delegable === false;
                        return <label key={permission.id} className={`mp-team-test-permission${disabled ? " is-locked" : ""}`}>
                          <input type="checkbox" checked={checked} disabled={disabled} onChange={() => togglePermission(permission.id)} />
                          <span><strong>{permission.label}</strong><small>{permission.description}</small></span>
                          {permission.delegable === false && <LockKeyhole aria-label="Permissão pessoal não delegável" />}
                        </label>;
                      })}</div>
                    </fieldset>)}
                    <p className="mp-team-test-footnote"><LockKeyhole aria-hidden="true" />Permissões pessoais não são delegáveis; a autorização real sempre é revalidada pelo servidor.</p>
                  </Card>
                </section>
              </div>
            ) : (
              <Card className="mp-team-test-members-panel p-0 gap-0">
                <div className="mp-team-test-panel-heading is-bordered"><div><h2>Integrantes e permissões efetivas</h2><p>Exemplos sintéticos. A soma abaixo mostra a união das ações dos perfis atribuídos.</p></div><span className="mp-team-test-status">{previewMembers.length} exemplos</span></div>
                <div className="mp-team-test-table-wrap"><table><thead><tr><th>Integrante</th><th>Perfis atribuídos</th><th>Complexidade da interface</th><th>Permissões efetivas</th><th>Ação</th></tr></thead><tbody>{previewMembers.map((member) => {
                  const memberProfiles = profiles.filter((profile) => member.profileIds.includes(profile.id));
                  const grants = [...new Set(memberProfiles.flatMap((profile) => profile.permissionIds))];
                  return <tr key={member.id}><td><span className="mp-team-test-member"><b>{member.initials}</b><span><strong>{member.name}</strong><small>{member.email}</small></span></span></td><td><span className="mp-team-test-chips">{memberProfiles.map((profile) => <span key={profile.id}>{selectedProfileName(profile.id)}</span>)}</span></td><td>{member.complexity}</td><td><strong>{grants.length}</strong> ações combinadas</td><td><button type="button" className="mp-team-test-text-button" onClick={() => setNotice(`A edição de ${member.name} é ilustrativa nesta prévia.`)}>Gerenciar</button></td></tr>;
                })}</tbody></table></div>
              </Card>
            )}

            <footer className="mp-team-test-footer"><span><span className="mp-team-test-footer-dot" />Modo de demonstração</span><span>Dados locais e fictícios · sem Firebase · sem alterações persistidas</span></footer>
          </section>
        </div>
      </div>
    </main>
  );
}
