import React, { useEffect, useState } from 'react';

const dateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' });
const today = dateFormat.format(new Date());
const initialStart = new Date(Date.parse(today + 'T12:00:00Z') - 6 * 86400000).toISOString().slice(0, 10);
const field = 'min-h-11 rounded-xl border bg-white px-3 py-2 text-sm text-foreground';
const button = 'min-h-11 rounded-full bg-primary px-5 py-2 font-bold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50';
const box = 'rounded-2xl border bg-white p-5 sm:p-6';
export async function localQuery(data: any) {
  const response = await fetch('/__preview/query', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data), signal: AbortSignal.timeout(100000) });
  const result = await response.json() as Record<string, any>;
  if (!response.ok) throw Error(result.error || 'Consulta não concluída.');
  return result;
}
function Dates({ start, end, setStart, setEnd, busy }: any) {
  return <><label className="grid gap-1 text-sm font-semibold">De<input className={field} type="date" value={start} max={end} disabled={busy} onInput={e => setStart(e.currentTarget.value)} onChange={e => setStart(e.target.value)} /></label><label className="grid gap-1 text-sm font-semibold">Até<input className={field} type="date" value={end} min={start} max={today} disabled={busy} onInput={e => setEnd(e.currentTarget.value)} onChange={e => setEnd(e.target.value)} /></label></>;
}
export function RealNews() {
  const [query, setQuery] = useState('');
  const [start, setStart] = useState(initialStart), [end, setEnd] = useState(today);
  const [result, setResult] = useState<any>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function search(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setResult(null);
    try { setResult(await localQuery({ action: 'webNews', name: query, start, end })); }
    catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <section className="space-y-5"><header><h1 className="text-2xl font-black">Notícias reais da web</h1><p className="mt-2 text-sm text-muted-foreground">Consulta ao RSS do Google News pelo leitor do projeto. Exibe título, veículo, data e link; não lê o conteúdo dos artigos.</p></header>
    <form className={box + ' flex flex-wrap items-end gap-4'} onSubmit={search}><label className="grid min-w-60 flex-1 gap-1 text-sm font-semibold">Nome ou expressão de pesquisa<input className={field} value={query} maxLength={200} disabled={busy} onChange={e => setQuery(e.target.value)} required /></label><Dates {...{ start, end, setStart, setEnd, busy }} /><button className={button} disabled={busy || !query.trim()}>{busy ? 'Consultando notícias reais…' : 'Consultar notícias reais'}</button></form>
    {busy && <p role="status">Consultando o RSS na internet. Se a fonte falhar, o erro será mostrado.</p>}
    {error && <p role="alert" className="rounded-xl border border-destructive p-4 text-destructive">{error}</p>}
    {result && <div className="space-y-4"><div className="rounded-xl border bg-secondary p-4 text-sm"><strong>{result.rows.length} notícias retornadas</strong><p>Fonte: {result.source} · Consulta: {new Date(result.checkedAt).toLocaleString('pt-BR')}</p><p className="mt-2">{result.scope}</p><p>Notícias jornalísticas não equivalem a publicações oficiais. Nenhum dado foi gravado em banco.</p></div>
      {!result.rows.length && <p>Nenhuma notícia retornada neste RSS para os filtros escolhidos. Isso não comprova ausência de notícias em outras fontes.</p>}
      <ol className="space-y-3" aria-label="Notícias reais encontradas">{result.rows.map((row: any, i: number) => <li key={row.url + i} className={box}><p className="mb-2 text-xs text-muted-foreground">{row.publisher} · {new Date(row.publishedAt).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</p><a className="text-lg font-bold text-primary underline" href={row.url} target="_blank" rel="noreferrer">{row.title} ↗</a></li>)}</ol>
    </div>}
  </section>;
}
export function RealOfficial({ terms }: { terms: string[] }) {
  const [sourceId, setSourceId] = useState('camara'), [sources, setSources] = useState<string[]>([]);
  const [start, setStart] = useState(initialStart), [end, setEnd] = useState(today);
  const [text, setText] = useState(terms.join('; '));
  const [result, setResult] = useState<any>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { let active = true; fetch('/__preview/sources').then(async r => await r.json() as { sources: string[] }).then(r => { if (active) setSources(r.sources); }).catch(() => { if (active) setError('Não foi possível carregar o registro local de fontes.'); }); return () => { active = false; }; }, []);
  async function search(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setResult(null);
    try {
      const response = await fetch('/__preview/collect', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sourceId, start, end, terms: text.split(/[;\n]/).map(t => t.trim()).filter(Boolean) }) });
      const job = await response.json() as { id: string; error?: string }; if (!response.ok) throw Error(job.error);
      const deadline = Date.now() + 150000;
      while (Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 1200));
        const state = await fetch('/__preview/job?id=' + encodeURIComponent(job.id)).then(async r => await r.json() as { status: string; error?: string; result?: any });
        if (state.status === 'error' || state.error && !state.result) throw Error(state.error);
        if (state.status === 'done') { setResult(state.result); return; }
      }
      throw Error('A consulta ainda não concluiu. O tempo desta prévia foi atingido; não há confirmação de ausência de resultados.');
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  }
  const labels: Record<string, string> = { camara: 'Câmara dos Deputados', senado: 'Senado Federal', dou: 'DOU (regular e extra)', 'executivo-df': 'Executivo — Distrito Federal', 'executivo-sp': 'Executivo — São Paulo', 'camara-comissoes': 'Comissões da Câmara', 'senado-comissoes': 'Comissões do Senado' };
  return <section className="space-y-5"><header><h1 className="text-2xl font-black">Informações oficiais reais</h1><p className="mt-2 text-sm text-muted-foreground">Executa os mesmos coletores do projeto, sem persistência. Matching por qualquer termo (OU), sem diferença de acentos ou caixa; SUS como palavra inteira.</p></header>
    <form className={box + ' space-y-4'} onSubmit={search}><div className="flex flex-wrap items-end gap-4"><label className="grid min-w-60 flex-1 gap-1 text-sm font-semibold">Fonte oficial<select className={field} value={sourceId} disabled={busy} onChange={e => setSourceId(e.target.value)}>{sources.map(id => <option key={id} value={id}>{labels[id] || id}</option>)}</select></label><Dates {...{ start, end, setStart, setEnd, busy }} /></div><label className="grid gap-1 text-sm font-semibold">Termos — separe expressões com ponto e vírgula<textarea className={field} value={text} disabled={busy} onChange={e => setText(e.target.value)} required /></label><button className={button} disabled={busy || !sources.length}>{busy ? 'Consultando a fonte oficial…' : 'Consultar fonte oficial'}</button><p className="text-xs text-muted-foreground">A consulta pode levar cerca de 90 segundos. Cada clique retoma o checkpoint desta fonte e período mantido na memória do servidor. Reiniciar o servidor limpa esse progresso. O orçamento é limitado e não comprova cobertura integral.</p></form>
    {busy && <p role="status">Coletor real em execução. Aguarde a leitura de páginas e documentos da fonte selecionada.</p>}
    {error && <p role="alert" className="rounded-xl border border-destructive p-4 text-destructive">{error}</p>}
    {result && <div className="space-y-4"><div className="rounded-xl border bg-secondary p-4 text-sm"><strong>{result.matchingEvents} correspondências neste lote · cobertura {result.status === 'ok' ? 'declarada pelo coletor, ainda não certificada' : result.status === 'partial' ? 'parcial' : 'indisponível'}</strong><p>{result.observationsRead} eventos lidos · fonte {result.sourceId} · {new Date(result.checkedAt).toLocaleString('pt-BR')}</p>{result.error && <p className="mt-2 text-destructive">{result.error}</p>}{result.warning && <details className="mt-2"><summary className="cursor-pointer font-semibold">Limites e pendências da consulta</summary><p className="mt-2 whitespace-pre-wrap">{result.warning}</p></details>}<p className="mt-2">Resultados de leitura, sem alertas ou boletins enviados. Com cobertura parcial, zero correspondências não confirma ausência. Limite de exibição: 150 resultados.</p></div>
      <ol className="space-y-3" aria-label="Informações oficiais encontradas">{result.rows.map((row: any) => <li key={row.id} className={box}><p className="mb-2 text-xs text-muted-foreground">{row.sourceId} · {row.date} · termos: {row.matchedTerms.join(', ')}</p><h2 className="text-lg font-bold">{row.title}</h2>{row.summary && <p className="mt-2 text-sm">{row.summary}</p>}<a className="mt-3 inline-block font-bold text-primary underline" href={row.url} target="_blank" rel="noreferrer">Abrir fonte oficial ↗</a>{row.text && <details className="mt-4 border-t pt-3"><summary className="cursor-pointer font-semibold">Texto recuperado pelo coletor</summary><p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">{row.text}</p>{row.textTruncated && <p className="mt-2 text-xs text-muted-foreground">Exibição limitada a 12 mil caracteres. Consulte o documento original para a íntegra.</p>}<p className="mt-3 break-all text-xs text-muted-foreground">SHA-256 do conteúdo: {row.contentSha256}</p></details>}{row.coverageWarnings.length > 0 && <p className="mt-3 text-xs text-amber-900">{row.coverageWarnings.join(' ')}</p>}</li>)}</ol>
    </div>}
  </section>;
}
