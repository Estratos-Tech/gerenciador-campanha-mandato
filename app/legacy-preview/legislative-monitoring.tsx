import { useMemo, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Bell,
  Check,
  ChevronDown,
  CirclePlus,
  Clock3,
  FileText,
  Landmark,
  Plus,
  Radar,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import "./legislative-monitoring.css";

type Topic = { id: string; title: string; cadence: "Diário" | "Semanal"; terms: string[]; sources: string[]; count: number; enabled: boolean };
const initialTopics: Topic[] = [
  { id: "health", title: "Saúde & Santas Casas", cadence: "Diário", terms: ["Santa Casa", "custeio SUS", "fila regional"], sources: ["Câmara", "Senado"], count: 4, enabled: true },
  { id: "mobility", title: "Mobilidade Urbana", cadence: "Diário", terms: ["transporte metropolitano", "tarifa zero"], sources: ["Câmara", "Comissões"], count: 2, enabled: true },
  { id: "education", title: "Educação Técnica & IFs", cadence: "Semanal", terms: ["ensino técnico", "campus estadual"], sources: ["Câmara", "Senado"], count: 1, enabled: true },
];
const initialAlerts = [
  { id: "pl-512-2026", kind: "Publicação Nova", code: "PL 512/2026", source: "Câmara", topic: "Saúde Regional", title: "Institui linha emergencial de custeio para Santas Casas com atendimento regional", url: "https://www.camara.leg.br/" },
  { id: "pl-1892-2025", kind: "Movimentação", code: "PL 1.892/2025", source: "CCJC", topic: "Mobilidade Intermunicipal", title: "Pautado para votação na reunião deliberativa da CCJC de 04/12 às 10h", url: "https://www.camara.leg.br/" },
];

export function LegislativeMonitoringView() {
  const [topics, setTopics] = useState(initialTopics);
  const [following, setFollowing] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [cadenceFilter, setCadenceFilter] = useState("Todas as frequências");
  const [showNewTopic, setShowNewTopic] = useState(false);
  const [refreshLabel, setRefreshLabel] = useState("Varrer fontes agora");
  const [notice, setNotice] = useState("");
  const [title, setTitle] = useState("");
  const [terms, setTerms] = useState("");
  const [cadence, setCadence] = useState<Topic["cadence"]>("Diário");

  const visibleTopics = useMemo(() => topics.filter((topic) =>
    (cadenceFilter === "Todas as frequências" || topic.cadence === cadenceFilter) &&
    `${topic.title} ${topic.terms.join(" ")}`.toLocaleLowerCase("pt-BR").includes(query.toLocaleLowerCase("pt-BR"))), [topics, cadenceFilter, query]);

  function addTopic(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanTitle = title.trim();
    const cleanTerms = terms.split(",").map((term) => term.trim()).filter(Boolean);
    if (!cleanTitle || cleanTerms.length === 0) return;
    setTopics((current) => [{ id: crypto.randomUUID(), title: cleanTitle, cadence, terms: cleanTerms, sources: ["Câmara", "Senado"], count: 0, enabled: true }, ...current]);
    setTitle(""); setTerms(""); setCadence("Diário"); setShowNewTopic(false);
    setNotice("Tema adicionado à lista.");
    window.setTimeout(() => setNotice(""), 3000);
  }

  return <section className="legacy-faithful mp-leg-monitor" aria-labelledby="leg-monitor-title">
    <header className="mp-leg-monitor-head">
      <div>
        <p className="mp-leg-monitor-eyebrow"><Radar size={16} /> Acompanhamento legislativo</p>
        <h1 id="leg-monitor-title">Monitoramento por tema</h1>
        <p className="mp-leg-monitor-lede">Acompanhe palavras-chave na Câmara, no Senado e nas comissões para identificar novas proposições e movimentações relevantes.</p>
      </div>
      <div className="mp-leg-monitor-actions">
        <button type="button" className="mp-leg-monitor-button secondary" onClick={() => { setRefreshLabel("Fontes consultadas"); window.setTimeout(() => setRefreshLabel("Varrer fontes agora"), 2400); }}><RefreshCw size={16} />{refreshLabel}</button>
        <button type="button" className="mp-leg-monitor-button primary" onClick={() => setShowNewTopic(true)}><Plus size={17} />Novo tema</button>
      </div>
    </header>

    <div className="mp-leg-monitor-summary" aria-label="Resumo de fontes oficiais">
      <div className="mp-leg-monitor-summary-icon"><Activity size={19} /></div>
      <div className="mp-leg-monitor-summary-copy"><strong>Saúde das fontes oficiais</strong><span>Conexão e consulta disponíveis</span></div>
      <div className="mp-leg-monitor-source"><i /> <span>Dados Abertos Câmara</span><strong>42 ms</strong></div>
      <div className="mp-leg-monitor-source"><i /> <span>Senado Federal</span><strong>51 ms</strong></div>
      <span className="mp-leg-monitor-updated"><Clock3 size={14} /> Atualizado há 12 min</span>
    </div>

    <section className="mp-leg-monitor-section" aria-labelledby="topics-heading">
      <div className="mp-leg-monitor-section-head">
        <div><div className="mp-leg-monitor-kicker">Seus acompanhamentos</div><h2 id="topics-heading">Temas monitorados <span>{topics.length}</span></h2></div>
        <div className="mp-leg-monitor-filters">
          <label className="mp-leg-monitor-search"><Search size={16} /><input aria-label="Buscar tema ou palavra-chave" placeholder="Buscar tema ou palavra-chave" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
          <label className="mp-leg-monitor-select"><span className="sr-only">Frequência</span><select value={cadenceFilter} onChange={(event) => setCadenceFilter(event.target.value)}><option>Todas as frequências</option><option>Diário</option><option>Semanal</option></select><ChevronDown size={15} /></label>
        </div>
      </div>
      <div className="mp-leg-monitor-topic-grid">
        {visibleTopics.map((topic) => <article className={`mp-leg-monitor-topic${topic.enabled ? "" : " is-paused"}`} key={topic.id}>
          <div className="mp-leg-monitor-topic-top"><span className="mp-leg-monitor-topic-icon"><Landmark size={18} /></span><span className={`mp-leg-monitor-cadence ${topic.cadence === "Diário" ? "daily" : "weekly"}`}><Clock3 size={13} />{topic.cadence}</span></div>
          <h3>{topic.title}</h3>
          <p className="mp-leg-monitor-terms-label">Palavras-chave</p>
          <div className="mp-leg-monitor-terms">{topic.terms.map((term) => <span key={term}>{term}</span>)}</div>
          <div className="mp-leg-monitor-topic-foot"><span><Landmark size={14} />{topic.sources.join(" + ")}</span><strong>{topic.count} {topic.count === 1 ? "novidade" : "novidades"}</strong></div>
          <button className="mp-leg-monitor-topic-toggle" type="button" aria-pressed={topic.enabled} onClick={() => setTopics((current) => current.map((row) => row.id === topic.id ? { ...row, enabled: !row.enabled } : row))}>{topic.enabled ? "Ativo" : "Pausado"}<span /></button>
        </article>)}
        <button className="mp-leg-monitor-add-card" type="button" onClick={() => setShowNewTopic(true)}><span><CirclePlus size={20} /></span><strong>Adicionar tema</strong><small>Configure palavras-chave e frequência</small></button>
      </div>
      {visibleTopics.length === 0 && <p className="mp-leg-monitor-empty">Nenhum tema corresponde aos filtros.</p>}
    </section>

    <section className="mp-leg-monitor-section mp-leg-monitor-alert-section" aria-labelledby="alerts-heading">
      <div className="mp-leg-monitor-section-head">
        <div><div className="mp-leg-monitor-kicker">Novas publicações e mudanças de pauta</div><h2 id="alerts-heading"><Bell size={20} /> Alertas e novidades <span className="mp-leg-monitor-today">Hoje</span></h2></div>
        <button type="button" className="mp-leg-monitor-link-button" onClick={() => setNotice("Exibindo os alertas recentes deste monitoramento.")}>Ver todos os alertas <ArrowUpRight size={15} /></button>
      </div>
      <div className="mp-leg-monitor-alert-list">
        {initialAlerts.map((alert) => <article className="mp-leg-monitor-alert" key={alert.id}>
          <span className={`mp-leg-monitor-alert-mark ${alert.kind === "Movimentação" ? "movement" : "publication"}`}>{alert.kind === "Movimentação" ? <Activity size={17} /> : <FileText size={17} />}</span>
          <div className="mp-leg-monitor-alert-body"><div className="mp-leg-monitor-alert-meta"><span>{alert.kind}</span><b>·</b><strong>{alert.code}</strong><span>· {alert.source}</span><em>Tema: {alert.topic}</em></div><h3>{alert.title}</h3><p><Clock3 size={13} /> Hoje, 09:42 <span>·</span> Assessoria Legislativa</p></div>
          <div className="mp-leg-monitor-alert-actions"><button type="button" className={`mp-leg-monitor-interest${following.includes(alert.id) ? " followed" : ""}`} onClick={() => setFollowing((current) => current.includes(alert.id) ? current.filter((id) => id !== alert.id) : [...current, alert.id])}>{following.includes(alert.id) ? <><Check size={15} /> Acompanhando</> : <><Bell size={15} /> Acompanhar</>}</button><a href={alert.url} target="_blank" rel="noreferrer">Ver origem <ArrowUpRight size={14} /></a></div>
        </article>)}
      </div>
    </section>

    {notice && <div className="mp-leg-monitor-toast" role="status">{notice}<button type="button" aria-label="Fechar aviso" onClick={() => setNotice("")}><X size={15} /></button></div>}
    {showNewTopic && <div className="mp-leg-monitor-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowNewTopic(false); }}><section className="mp-leg-monitor-dialog" role="dialog" aria-modal="true" aria-labelledby="new-topic-title"><header><div><p className="mp-leg-monitor-kicker">Novo acompanhamento</p><h2 id="new-topic-title">Adicionar tema</h2></div><button type="button" aria-label="Fechar" onClick={() => setShowNewTopic(false)}><X size={18} /></button></header><form onSubmit={addTopic}><label>Nome do tema<input autoFocus required value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Ex.: Saúde regional" /></label><label>Palavras-chave <small>Separe os termos por vírgula.</small><textarea required value={terms} onChange={(event) => setTerms(event.target.value)} placeholder="Ex.: atenção básica, fila regional" rows={3} /></label><label>Frequência<select value={cadence} onChange={(event) => setCadence(event.target.value as Topic["cadence"])}><option>Diário</option><option>Semanal</option></select></label><div className="mp-leg-monitor-dialog-info"><Landmark size={16} /> Fontes consultadas: Câmara e Senado</div><footer><button type="button" className="mp-leg-monitor-button secondary" onClick={() => setShowNewTopic(false)}>Cancelar</button><button type="submit" className="mp-leg-monitor-button primary"><Plus size={16} />Salvar tema</button></footer></form></section></div>}
  </section>;
}
