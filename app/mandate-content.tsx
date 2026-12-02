"use client";
import { useEffect, useRef, useState } from "react";
import {
  queryMandatePublic,
  type MandatePublicQuery,
} from "@/lib/mandate-public-client";
import { StatePicker } from "./mandate-geography";
import { MandatePortrait } from "./mandate-portrait";
import { TopicNewsSearch } from "./topic-news-search";
import { OfficialSourceSearch } from "./official-source-search";
import { BRAZIL_STATES, TSE_OFFICES, candidatePhotoUrl } from "@/lib/tse-results";
const input = "rounded-xl border bg-white px-4 py-3 text-black";
const button = "rounded-full border px-5 py-3 font-bold disabled:opacity-50";
const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
function day(delta = 0) {
  const d = new Date();
  d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function OfficialLink({
  url,
  children,
}: {
  url: string;
  children: React.ReactNode;
}) {
  if (!/^https?:\/\//i.test(url || "")) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="font-bold text-primary underline"
    >
      {children} ↗
    </a>
  );
}
function Notice({
  result,
  error,
  loading,
}: {
  result: any;
  error: string;
  loading: boolean;
}) {
  return (
    <>
      <p className="text-sm text-muted-foreground">{result?.scope}</p>
      {result?.checkedAt && (
        <p className="text-xs text-muted-foreground">
          Consultado em {new Date(result.checkedAt).toLocaleString("pt-BR")}
        </p>
      )}
      {result?.warnings?.map((w: string) => (
        <p className="rounded-xl border p-3 text-amber-800" key={w}>
          {w}
        </p>
      ))}
      {loading && <p role="status">Consultando fontes oficiais…</p>}
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-destructive p-4 text-destructive"
        >
          {error}
        </p>
      )}
    </>
  );
}
function SpeechText({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return <details className="mb-4 rounded-xl border p-4" onToggle={e => setOpen(e.currentTarget.open)}><summary className="font-bold cursor-pointer">Ler texto da fonte</summary>{open && <p className="mt-4 whitespace-pre-line">{text}</p>}</details>;
}
export function MandateCommunication({
  name,
  tenantId,
  publicQuery = queryMandatePublic,
}: {
  name: string;
  tenantId?: string;
  publicQuery?: MandatePublicQuery;
}) {
  const [start, setStart] = useState(day(-30)),
    [end, setEnd] = useState(day()),
    [result, setResult] = useState<any>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [relation, setRelation] = useState("Todas"),
    [visible, setVisible] = useState(20),
    [showErrors, setShowErrors] = useState(false),
    [sourceFilter, setSourceFilter] = useState("Todas as fontes");
  const [mode, setMode] = useState('official');
  const modePicker = <nav aria-label="Modo de comunicação" className="flex flex-wrap gap-3">
    {[['official', 'Comunicação oficial'], ['web', 'Notícias por tema'], ['themes', 'Fontes oficiais por tema']].map(([value, label]) =>
      <button key={value} type="button" className={button + " focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary " + (mode === value ? "bg-white text-black" : "bg-transparent text-foreground")} aria-pressed={mode === value} onClick={() => {
        if (mode === value) return;
        run.current++; setLoading(false); setResult(null); setError(''); setMode(value);
      }}>{label}</button>)}
  </nav>;
  const run = useRef(0);
  useEffect(() => { run.current++; setResult(null); setError(''); setLoading(false); return () => { run.current++; }; }, [name, tenantId]);
  async function search() {
    const current = ++run.current;
    setLoading(true);
    setError("");
    setResult(null);
    setShowErrors(false);
    setVisible(20);
    let offset: number | null = 0, snapshot = '', accumulated: any[] = [], warnings: string[] = [], unavailable: any[] = [];
    try {
      do {
        const response: any = (await publicQuery({ action: 'communication', start, end, name, tenantId, offset, snapshot, sourceFilter })).data;
        if (run.current !== current) return;
        accumulated.push(...response.rows);
        // The same published speech may be present in the REST API and the legacy service.
        const unique = new Map<string, any>();
        for (const r of accumulated) {
          const key = r.source + '|' + norm(r.author || '').replace(/^dr[. ]+/, '') + '|' + r.date + '|' + norm(r.text || r.summary || '').replace(/[^a-z0-9]+/g, ' ').trim();
          const previous = unique.get(key);
          unique.set(key, { ...previous, ...r, audio: r.audio || previous?.audio, video: r.video || previous?.video });
        }
        warnings = [...new Set([...warnings, ...(response.warnings || [])])];
        unavailable.push(...(response.unavailable || []));
        setResult({ ...response, rows: [...unique.values()].sort((a,b) => b.date.localeCompare(a.date)), warnings, unavailable });
        offset = response.nextOffset ?? null;
        snapshot = response.snapshot;
      } while (offset !== null && run.current === current);
    } catch (e: any) {
      if (run.current === current) setError(e.message + ' A leitura não foi concluída; os resultados já encontrados foram preservados.');
    } finally {
      if (run.current === current) setLoading(false);
    }
  }
  const rows = (result?.rows || []).filter(
    (r: any) => (relation === "Todas" || r.relation === relation) && (sourceFilter === "Todas as fontes" || r.source === sourceFilter),
  );
  const issues = [...new Map((result?.unavailable || []).map((item: any) => [item.source + '|' + item.date + '|' + item.url + '|' + item.reason, item])).values()] as any[];
  for (const warning of result?.warnings || []) {
    if (/^\d+ (transcrição|evento)/.test(warning) || issues.some(item => warning.startsWith(item.source + ':'))) continue;
    issues.push({source:'Consulta', reason:warning});
  }
  if (error) issues.push({source:'Consulta', reason:error});
  const failedDocuments = issues.filter(item => item.kind !== 'source' && item.url).length;
  const readCount = Math.max(0, (result?.scanned || 0) - failedDocuments);
  if (mode === 'themes') return <section className="space-y-6">
    {modePicker}
    {tenantId ? <OfficialSourceSearch tenantId={tenantId} /> : <p>Selecione o cliente para pesquisar.</p>}
  </section>;
  if (mode === 'web') return <section className="space-y-6">
    {modePicker}
    {tenantId ? <TopicNewsSearch tenantId={tenantId} /> : <p>Selecione o cliente para pesquisar.</p>}
  </section>;
  return (
    <section className="space-y-6">
      {modePicker}
      <header>
        <p className="eyebrow">Voz do mandato</p>
        <h1 className="mt-2">Comunicação</h1>
        <p className="mt-3">
          Falas e menções a{" "}
          <strong>{name || "parlamentar não cadastrado"}</strong> na Câmara, no Senado e nas notícias oficiais do STF.
        </p>
      </header>
      <article className="rounded-2xl border bg-card p-6 space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <label>
            De
            <input
              disabled={loading}
              aria-label="Comunicação: data inicial"
              className={input + " block"}
              type="date"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label>
            Até
            <input
              disabled={loading}
              aria-label="Comunicação: data final"
              className={input + " block"}
              type="date"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
          <button
            disabled={loading || !name}
            className={button + " bg-primary text-primary-foreground"}
            onClick={search}
          >
            Buscar comunicações
          </button>
          <select aria-label="Fonte da comunicação" className={input} value={sourceFilter} onChange={e=>setSourceFilter(e.target.value)}>
            {['Todas as fontes','Câmara','Senado','STF'].map(value=><option key={value}>{value}</option>)}
          </select>
          <select
            aria-label="Tipo de comunicação"
            className={input}
            value={relation}
            onChange={(e) => setRelation(e.target.value)}
          >
            {["Todas", "Fala do cliente", "Menção ao cliente"].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </div>
        <p className="text-sm text-muted-foreground">
          Até 32 dias por consulta. A busca lê os textos integrais publicados em etapas. Falas ainda não transcritas podem aparecer somente após publicação da fonte oficial. O STF cobre notícias institucionais, não todas as falas de sessões ou processos.
        </p>
      </article>
      {(result || error || loading) && <article className="rounded-2xl border bg-card p-5 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <strong>{result?.rows?.length || 0} publicações encontradas</strong>
          <span>{readCount} transcrições lidas</span>
          <button type="button" className={button} aria-expanded={showErrors} onClick={()=>setShowErrors(value=>!value)}>Erros ({issues.length})</button>
          <span role="status" className="text-sm">{loading ? `Pesquisando: ${result?.scanned || 0} de ${result?.total || '…'} transcrições examinadas` : error || issues.length ? 'Consulta com falhas de cobertura' : 'Consulta concluída'}</span>
        </div>
        {result?.checkedAt && <p className="text-xs text-muted-foreground">Atualizado em {new Date(result.checkedAt).toLocaleString('pt-BR')}</p>}
        {showErrors && <div role="region" aria-label="Erros da consulta de comunicação" className="space-y-3 border-t pt-3">
          {!issues.length && <p>Nenhuma falha registrada nesta consulta.</p>}
          {issues.map((item,index)=><div key={item.url + String(index)} className="rounded-xl border p-3 text-sm"><strong>{item.source}{item.date ? ' · ' + item.date : ''}</strong><p>{item.reason}</p>{item.url && <OfficialLink url={item.url}>Conferir na fonte</OfficialLink>}</div>)}
        </div>}
      </article>}
      {loading && <button className={button} onClick={() => { run.current++; setLoading(false); setError('Consulta interrompida. Inicie novamente para completar a cobertura.'); }}>Interromper leitura</button>}
      <details className="rounded-2xl border p-5">
        <summary className="font-bold cursor-pointer">Diários e assinatura oficial da Câmara</summary>
        <p className="my-3">O serviço “Siga por e-mail” envia um boletim de atividade parlamentar. Ele não equivale a um alerta de todas as menções. Esta tela pesquisa as transcrições oficiais; o boletim exige inscrição na Câmara.</p>
        {result?.subscriptionUrl && <OfficialLink url={result.subscriptionUrl}>Siga o parlamentar por e-mail</OfficialLink>}
        <div className="mt-3"><OfficialLink url="https://www.camara.leg.br/internet/sitaqweb/pesquisadiscursosif.asp">Pesquisar no Banco de Discursos e Notas Taquigráficas</OfficialLink></div>
        <div className="mt-3"><OfficialLink url="https://imagem.camara.leg.br/diarios.asp">Diário da Câmara dos Deputados</OfficialLink></div>
      </details>
      {result && !loading && !rows.length && (
        <p>Nenhum registro correspondente encontrado neste período e filtro.</p>
      )}
      <div className="grid gap-4">
        {rows.slice(0, visible).map((r: any) => (
          <article
            key={r.source + r.id}
            className="rounded-2xl border bg-card p-6"
          >
            <p className="eyebrow">
              {r.source} · {r.date} · {r.relation}
            </p>
            <h2 className="my-3 text-xl font-bold">{r.author}</h2>
            <p className="mb-4 whitespace-pre-line">
              {r.summary ||
                "Resumo não disponível. Consulte o pronunciamento original."}
            </p>
            <p className="mb-3 text-sm text-muted-foreground">{r.kind} · {r.matchSource}</p>
            {r.text && <SpeechText text={r.text} />}
            <OfficialLink url={r.url}>{r.source === "STF" ? "Notícia original no STF" : "Discurso original"}</OfficialLink>
            {r.audio && <div><OfficialLink url={r.audio}>Áudio oficial</OfficialLink></div>}
            {r.video && <div><OfficialLink url={r.video}>Vídeo oficial</OfficialLink></div>}
            {r.diary?.map((d: any) => (
              <div key={d.url} className="mt-3">
                <OfficialLink url={d.url}>
                  {d.title} · página {d.page}
                </OfficialLink>
              </div>
            ))}
          </article>
        ))}
      </div>
      {rows.length > visible && <button className={button} onClick={() => setVisible(v => v + 20)}>Mostrar mais 20 registros ({rows.length} encontrados)</button>}
    </section>
  );
}
export function MandateLegislativeActivity({
  publicQuery = queryMandatePublic,
}: {
  publicQuery?: MandatePublicQuery;
}) {
  const [action, setAction] = useState("votes"),
    [source, setSource] = useState("camara"),
    [start, setStart] = useState(day(-30)),
    [end, setEnd] = useState(day()),
    [result, setResult] = useState<any>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [searchText, setSearchText] = useState("");
  async function search(page = 1) {
    setLoading(true);
    setError("");
    try {
      const r = (await publicQuery({ action, source, start, end, page })).data;
      setResult((old: any) =>
        page > 1 ? { ...r, rows: [...(old?.rows || []), ...r.rows] } : r,
      );
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  function reset() {
    setResult(null);
    setError("");
  }
  return (
    <article className="rounded-2xl border bg-card p-6 space-y-5">
      <header>
        <p className="eyebrow">Atividade legislativa</p>
        <h2 className="mt-2 text-2xl font-black">Votações e leis</h2>
        <p className="mt-2">
          Veja resultados de votações e leis publicadas. As pautas futuras estão
          nos links da programação oficial da agenda acima.
        </p>
      </header>
      <div className="flex flex-wrap gap-3">
        <select
          aria-label="Tipo de atividade legislativa"
          disabled={loading}
          className={input}
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            reset();
          }}
        >
          <option value="votes">Votações realizadas</option>
          <option value="laws">Virou lei · leis ordinárias federais</option>
        </select>
        {action === "votes" && (
          <select
            aria-label="Casa legislativa"
            disabled={loading}
            className={input}
            value={source}
            onChange={(e) => {
              setSource(e.target.value);
              reset();
            }}
          >
            <option value="camara">Câmara</option>
            <option value="senado">Senado</option>
          </select>
        )}
        <label>
          De
          <input
            disabled={loading}
            className={input + " block"}
            type="date"
            value={start}
            onChange={(e) => {
              setStart(e.target.value);
              reset();
            }}
          />
        </label>
        <label>
          Até
          <input
            disabled={loading}
            className={input + " block"}
            type="date"
            value={end}
            onChange={(e) => {
              setEnd(e.target.value);
              reset();
            }}
          />
        </label>
        <button
          disabled={loading}
          className={button + " bg-primary text-primary-foreground"}
          onClick={() => search()}
        >
          Consultar
        </button>
      </div>
      <input
        className={input + " w-full"}
        placeholder="Filtrar os resultados carregados por assunto"
        aria-label="Assunto legislativo"
        value={searchText}
        onChange={(e) => setSearchText(e.target.value)}
      />
      <Notice result={result} error={error} loading={loading} />
      {result && !result.rows?.length && (
        <p>Nenhum registro retornado para o período.</p>
      )}
      <div className="grid gap-3">
        {result?.rows
          ?.filter((r: any) =>
            norm(r.title + " " + r.summary).includes(norm(searchText)),
          )
          .map((r: any) => (
            <div key={r.id} className="rounded-xl border p-5">
              <p className="eyebrow">
                {r.source} · {r.start?.slice(0, 10)}
              </p>
              <h3 className="my-2 font-bold">{r.title}</h3>
              <p>{r.summary}</p>
              <p className="my-3 font-semibold">{r.status}</p>
              <OfficialLink url={r.url}>Consultar fonte oficial</OfficialLink>
            </div>
          ))}
      </div>
      {result?.nextPage && (
        <button
          disabled={loading}
          className={button}
          onClick={() => search(result.nextPage)}
        >
          Carregar mais votações
        </button>
      )}
    </article>
  );
}
const themes: [string, string[]][] = [
  ["Todos", []],
  ["Saúde", ["saude", "sus", "hospital", "medic"]],
  ["Educação", ["educa", "escola", "professor", "ensino"]],
  ["Segurança", ["seguranca", "policia", "violencia"]],
  ["Economia e emprego", ["economia", "emprego", "trabalho", "renda"]],
  ["Contas públicas", ["imposto", "tribut", "fiscal", "orcamento"]],
  ["Meio ambiente", ["ambiente", "clima", "sustent", "floresta"]],
  ["Agricultura", ["agric", "rural", "campo"]],
  ["Infraestrutura", ["transporte", "infraestrutura", "mobilidade", "rodovia"]],
];
export function MandateProposals({
  publicQuery = queryMandatePublic,
}: { publicQuery?: MandatePublicQuery }) {
  const [params] = useState(() => new URLSearchParams(window.location.search));
  const offices = [...TSE_OFFICES, {code: '11', label: 'Prefeito'}, {code: '13', label: 'Vereador'}];
  const [office, setOffice] = useState(params.get('cargo') || '1');
  const [uf, setUf] = useState(params.get('cargo') === '8' ? 'df' : ['11','13'].includes(params.get('cargo') || '') && (!params.get('uf') || params.get('uf')?.toLowerCase() === 'df') ? 'ac' : (params.get('uf') || 'df').toLowerCase());
  const [city, setCity] = useState('');
  const [cities, setCities] = useState<any[]>([]);
  const [result, setResult] = useState<any>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [documents, setDocuments] = useState<Record<string, any>>({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [citiesLoading, setCitiesLoading] = useState(false);
  const [theme, setTheme] = useState('Todos');
  const [candidateText, setCandidateText] = useState(params.get('nome') || '');
  const [visiblePages, setVisiblePages] = useState(10);
  const [retry, setRetry] = useState(0);
  const generation = useRef(0);
  const candidatesRef = useRef<HTMLElement>(null);
  const scrollOnLoad = useRef(false);
  const municipal = ['11', '13'].includes(office);
  const territory = office === '1' ? 'BR' : municipal ? city : uf.toUpperCase();
  const ready = Boolean(territory) && (!municipal || cities.some(c => c.id === city)) && !(municipal && uf === 'df') && !(office === '8' && uf !== 'df');
  const stateName = BRAZIL_STATES.find(([code]) => code === uf)?.[1] || uf.toUpperCase();
  const place = office === '1' ? 'Brasil' : municipal ? cities.find(c => c.id === city)?.name : stateName;
  const officeLabel = offices.find(o => o.code === office)?.label || 'Candidaturas';
  const year = municipal ? 2024 : 2026;
  function resetDispute() {
    generation.current++;
    setResult(null); setSelected([]); setDocuments({}); setError(''); setCandidateText('');
  }
  function chooseOffice(code: string) {
    if (code === office) return;
    resetDispute(); setCity(''); setCities([]); setOffice(code);
    if (code === '8') setUf('df');
    else if (['11','13'].includes(code) && uf === 'df') setUf('ac');
  }
  function chooseState(code: string) {
    if (code === uf) { candidatesRef.current?.scrollIntoView({behavior:'smooth', block:'start'}); return; }
    resetDispute(); setCity(''); setCities([]); setUf(code);
    scrollOnLoad.current = !municipal;
  }
  useEffect(() => {
    if (!municipal || uf === 'df') return;
    let alive = true;
    setCitiesLoading(true);
    publicQuery({action: 'proposalCities', uf}).then(r => {
      if (!alive) return;
      setCities(r.data.rows);
      const pre = r.data.rows.find((c: any) => c.ibge === params.get('municipio'));
      if (pre) setCity(pre.id);
    }).catch(e => { if (alive) setError(e.message); })
      .finally(() => { if (alive) setCitiesLoading(false); });
    return () => { alive = false; };
  }, [uf, office, municipal, publicQuery, params, retry]);
  useEffect(() => {
    const request = ++generation.current;
    setResult(null); setSelected([]); setDocuments({}); setVisiblePages(10);
    if (!ready) { setLoading(false); return; }
    setLoading(true); setError('');
    publicQuery({action: 'proposalCandidates', office, territory}).then(r => {
      if (generation.current !== request) return;
      setResult(r.data);
    }).catch(e => { if (generation.current === request) setError(e.message); })
      .finally(() => { if (generation.current === request) setLoading(false); });
    return () => { generation.current++; };
  }, [office, territory, ready, publicQuery, retry]);
  useEffect(() => {
    if (result && scrollOnLoad.current) {
      scrollOnLoad.current = false;
      candidatesRef.current?.scrollIntoView({behavior:'smooth', block:'start'});
    }
  }, [result]);
  async function toggle(id: string) {
    if (selected.includes(id)) { setSelected(v => v.filter(x => x !== id)); return; }
    if (selected.length >= 4) return;
    setSelected(v => [...v, id]); setVisiblePages(10);
    if (documents[id]) return;
    const request = generation.current;
    setDocuments(v => ({...v, [id]: {loading: true}}));
    try {
      const r = await publicQuery({action: 'proposalDocument', office, territory, id});
      if (generation.current === request) setDocuments(v => ({...v, [id]: r.data}));
    } catch (e: any) {
      if (generation.current === request) setDocuments(v => ({...v, [id]: {error:e.message}}));
    }
  }
  function portrait(r: any) {
    const definition = TSE_OFFICES.find(o => o.code === office);
    return {...r, photoYear: year, photoTerritory: territory, photoUrl: r.photoUrl || (definition
      ? candidatePhotoUrl({office: definition, uf, sequence: r.id})
      : `https://resultados.tse.jus.br/oficial/ele2024/619/fotos/${uf}/${r.id}.jpeg`)};
  }
  const filteredCandidates = (result?.rows || []).filter((r: any) => norm(r.name).includes(norm(candidateText)))
    .sort((a: any,b: any) => a.name.localeCompare(b.name, 'pt-BR'));
  return (
    <section className="proposal-explorer space-y-6">
      <header className="proposal-intro">
        <div><p className="eyebrow">Compromissos nas urnas</p><h1 className="mt-2">Propostas</h1><p className="mt-3">Um lugar para conhecer e comparar os planos de quem representa cada território.</p></div>
        <span className="proposal-edition">Gerais <strong>2026</strong><span>Municipais · 2024</span></span>
      </header>
      <article className="proposal-panel">
        <div className="proposal-step"><span>01</span><div><h2>Escolha a disputa</h2><p>Selecione o cargo e explore os estados no mapa.</p></div></div>
        <div className="flex flex-wrap gap-2" aria-label="Cargo">
          {offices.map(o => <button key={o.code} className={button + (office === o.code ? ' bg-primary text-primary-foreground' : '')} aria-pressed={office === o.code} onClick={() => chooseOffice(o.code)}>{o.label}</button>)}
        </div>
        {office === '1' ? <div className="proposal-national"><strong>Presidência da República</strong><span>Todo o Brasil · Eleição de 2026</span></div> : <StatePicker value={uf} onChange={chooseState} allowed={BRAZIL_STATES.filter(([code]) => office === '8' ? code === 'df' : !municipal || code !== 'df').map(([code]) => code)} />}
        {municipal && <label className="block font-bold">Município de {stateName}<select aria-label="Município" disabled={citiesLoading} className={input + ' mt-2 block w-full'} value={city} onChange={e => { resetDispute(); setCity(e.target.value); scrollOnLoad.current = true; }}><option value="">{citiesLoading ? 'Carregando municípios…' : 'Escolha o município'}</option>{cities.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
        <p className="text-sm text-muted-foreground">Planos registrados no TSE para presidente, governador e prefeito. Os demais cargos podem não ter documento publicado. Projetos de lei estão em Pesquisa legislativa.</p>
      </article>
      <Notice result={null} error={error} loading={loading} />
      {error && <button className={button} onClick={() => setRetry(v => v+1)}>Tentar novamente</button>}
      {result && <article ref={candidatesRef} className="proposal-panel scroll-mt-24" aria-busy={loading}>
        <div className="proposal-step"><span>02</span><div><h2>Quem comparar · {place}</h2><p>{officeLabel} · {year} · Escolha até quatro candidaturas.</p></div><strong className="proposal-count">{selected.length}/4</strong></div>
        {(result.rows.length > 12 || candidateText) && <input aria-label="Buscar candidato" className={input+' w-full'} placeholder="Encontrar uma candidatura pelo nome" value={candidateText} onChange={e => setCandidateText(e.target.value)} />}
        <div className="proposal-candidates">
          {filteredCandidates.map((r: any) => <button key={`${office}:${territory}:${r.id}`} aria-label={`${selected.includes(r.id) ? 'Remover' : 'Comparar'} ${r.name}`} aria-pressed={selected.includes(r.id)} disabled={selected.length >= 4 && !selected.includes(r.id)} onClick={() => toggle(r.id)} className="proposal-candidate">
            <MandatePortrait compact person={portrait(r)} uf={uf} publicQuery={publicQuery} />
            <span className="min-w-0 flex-1"><strong className="block">{r.name}</strong><small>{r.party} · {r.year}</small></span><span className="proposal-check" aria-hidden="true">{selected.includes(r.id) ? '✓' : '+'}</span>
          </button>)}
        </div>
        {!filteredCandidates.length && <p>{result.rows.length ? 'Nenhum nome corresponde à busca.' : 'Nenhuma candidatura retornada pela fonte.'}</p>}
        <p className="text-sm text-muted-foreground">Fonte: {result.source || 'Tribunal Superior Eleitoral'} · Fotos oficiais da candidatura.</p>
      </article>}
      <article className="proposal-panel">
        <div className="proposal-step"><span>03</span><div><h2>O que você quer conhecer?</h2><p>Toque em um tema para ver os trechos dos planos selecionados.</p></div></div>
        <div className="flex flex-wrap gap-2" aria-label="Temas das propostas">{themes.map(([label]) => <button className={button + (theme === label ? ' bg-primary text-primary-foreground' : '')} key={label} aria-pressed={theme === label} onClick={() => {setTheme(label); setVisiblePages(10);}}>{label}</button>)}</div>
        {!selected.length && <p className="proposal-empty">Selecione uma candidatura acima para abrir a proposta completa e explorar seus temas.</p>}
        <p className="text-sm text-muted-foreground">Trechos originais, localizados por termos do tema. Consulte o contexto no PDF. Documentos digitalizados podem não ter texto pesquisável.</p>
      </article>
      {selected.map((id) => {
        const candidate = result?.rows.find((r: any) => r.id === id),
          d = documents[id];
        const keys = themes.find(([t]) => t === theme)?.[1] || [];
        const pages =
          d?.rows?.flatMap((doc: any) =>
            doc.pages
              .filter(
                (p: any) =>
                  (!keys.length ||
                    keys.some((k) => norm(p.text).includes(k))),
              )
              .map((p: any) => ({ ...p, url: doc.url })),
          ) || [];
        return (
          <article
            key={id}
            className="rounded-2xl border bg-card p-6 space-y-4"
          >
            <div className="flex items-center gap-4">
              {candidate && <MandatePortrait compact person={portrait(candidate)} uf={uf} publicQuery={publicQuery} />}
              <div><p className="eyebrow">{theme === 'Todos' ? 'Plano de governo' : theme}</p><h2 className="text-2xl font-black">{candidate?.name}</h2><p>{candidate?.party} · {candidate?.year}</p></div>
            </div>
            <Notice result={d} error={d?.error || ""} loading={!!d?.loading} />
            <OfficialLink url={candidate?.url}>
              Candidatura oficial
            </OfficialLink>
            {d?.rows?.map((doc: any) => <div key={doc.id} className="rounded-xl border border-primary/20 bg-primary/5 p-5 space-y-3">
              <strong className="block">{doc.title}{doc.totalPages ? ` · ${doc.totalPages} páginas` : ''}</strong>
              {doc.url ? <OfficialLink url={doc.url}>Abrir / baixar proposta completa (PDF)</OfficialLink> : <p>Anexo temporariamente indisponível para leitura no sistema.</p>}
              <div><OfficialLink url={doc.sourceUrl}>Arquivo original publicado pelo TSE (ZIP)</OfficialLink></div>
              {doc.extraction === 'image-only' && <p>PDF digitalizado sem texto pesquisável. A proposta completa está disponível acima.</p>}
            </div>)}
            {d && !d.loading && !d.error && !pages.length && (
              <p>
                {d.rows?.length
                  ? "Nenhum trecho correspondente aos filtros."
                  : "Nenhum plano de governo publicado para esta candidatura no acervo consultado do TSE."}
              </p>
            )}
            {pages.slice(0, visiblePages).map((p: any, i: number) => (
              <div
                key={i}
                className="rounded-xl border-l-4 border-primary bg-muted p-5"
              >
                <p className="whitespace-pre-line leading-relaxed">{p.text}</p>
                <div className="mt-4">
                  <OfficialLink url={p.url + "#page=" + p.page}>
                    Página {p.page} do documento original
                  </OfficialLink>
                </div>
              </div>
            ))}
            {pages.length>visiblePages&&<button className={button} onClick={()=>setVisiblePages(v=>v+10)}>Mostrar mais 10 páginas ({pages.length} encontradas)</button>}
          </article>
        );
      })}
    </section>
  );
}
