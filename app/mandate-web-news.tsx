import { useEffect, useRef, useState } from 'react';
import type { MandatePublicQuery } from '@/lib/mandate-public-client';

type WebNewsRow = { title: string; publishedAt: string; url: string };
type WebNewsResult = {
  rows: WebNewsRow[]; count: number; checkedAt: string;
  nextRefreshAt: string; fromCache: boolean; stale: false;
};
const publicationDate = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' });

function validRow(value: unknown): value is WebNewsRow {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<WebNewsRow>;
  if (typeof row.title !== 'string' || !row.title.trim() ||
      typeof row.publishedAt !== 'string' || typeof row.url !== 'string') return false;
  // Accept a calendar date or the ISO timestamp returned by the callable.
  if (!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)?$/.test(row.publishedAt) ||
      !Number.isFinite(Date.parse(row.publishedAt))) return false;
  const date = row.publishedAt.slice(0, 10);
  if (new Date(date).toISOString().slice(0, 10) !== date) return false;
  try {
    const url = new URL(row.url);
    return url.protocol === 'https:' && url.hostname === 'news.google.com' &&
      !url.port && !url.username && !url.password && /^\/rss\/articles\/[A-Za-z0-9_-]+$/.test(url.pathname);
  } catch { return false; }
}

function day(delta = 0) {
  const date = new Date();
  date.setDate(date.getDate() + delta);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function MandateWebNews({ name, tenantId, publicQuery }: {
  name: string; tenantId?: string; publicQuery: MandatePublicQuery;
}) {
  const [start, setStart] = useState(day(-30));
  const [end, setEnd] = useState(day());
  const [result, setResult] = useState<WebNewsResult | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const generation = useRef(0);
  useEffect(() => {
    generation.current++;
    setResult(null); setError(''); setLoading(false);
    return () => { generation.current++; };
  }, [name, tenantId]);
  async function search() {
    const current = ++generation.current;
    setError(''); setLoading(true);
    try {
      const { data } = await publicQuery({ action: 'webNews', tenantId, start, end });
      if (generation.current === current) setResult({
        rows: Array.isArray(data.rows) ? data.rows.filter(validRow) : [],
        count: data.count, checkedAt: data.checkedAt,
        nextRefreshAt: data.nextRefreshAt, fromCache: data.fromCache, stale: data.stale,
      });
    } catch (e: unknown) {
      if (generation.current === current) setError(e instanceof Error ? e.message : 'Não foi possível consultar as notícias.');
    } finally {
      if (generation.current === current) setLoading(false);
    }
  }
  function reset() { generation.current++; setResult(null); setError(''); setLoading(false); }
  return <article className="rounded-2xl border bg-card p-6 space-y-4" aria-busy={loading}>
    <h2 className="text-2xl font-bold">Notícias na web</h2>
    <p>Buscar pelo parlamentar cadastrado: <strong>{name || 'parlamentar não cadastrado'}</strong>. A identidade é confirmada pelo cadastro do cliente no servidor.</p>
    <p>Consulta separada das fontes oficiais. Somente metadados do Google News RSS; não acessamos o conteúdo dos artigos.</p>
    <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); void search(); }}>
      <label>De<input required disabled={loading} aria-label="Notícias na web: data inicial" className="block rounded-xl border px-4 py-3" type="date" value={start} onChange={e => { setStart(e.target.value); reset(); }} /></label>
      <label>Até<input required disabled={loading} aria-label="Notícias na web: data final" className="block rounded-xl border px-4 py-3" type="date" min={start} value={end} onChange={e => { setEnd(e.target.value); reset(); }} /></label>
      <button disabled={loading || !name || !start || !end} className="rounded-full border bg-primary px-5 py-3 font-bold text-primary-foreground disabled:opacity-50" type="submit">Buscar notícias / carregar cache</button>
    </form>
    <p className="text-sm text-muted-foreground">Até 32 dias por consulta, incluindo a data final. Sem filtro de localidade. Cobertura limitada pelo Google News, sujeita a homônimos; não representa todas as notícias nem confirma menções no conteúdo.</p>
    <p className="text-sm text-muted-foreground">Exibimos somente título, data de publicação e link para a matéria. O link pode ser intermediário do Google News RSS. A mesma pesquisa usa cache por 30 minutos após uma consulta bem-sucedida. Outro período permite uma nova pesquisa; recarregar esta página não reinicia o prazo.</p>
    {loading && <p role="status">Consultando Google News RSS…</p>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {result && <div role="status">
      <p>{result.rows.length ? `Consulta concluída: ${result.rows.length} notícias exibidas.` : result.count ? 'Consulta concluída: nenhum item com título, data e link válidos para exibir. Isso não comprova ausência de notícias.' : 'Consulta concluída: nenhum item retornado pelo RSS neste período. Isso não comprova ausência de notícias.'}</p>
      <p className="text-xs">Atualizado em <time dateTime={result.checkedAt}>{new Date(result.checkedAt).toLocaleString('pt-BR')}</time></p>
      {result.nextRefreshAt && <p className="text-xs">Próxima consulta externa disponível em <time dateTime={result.nextRefreshAt}>{new Date(result.nextRefreshAt).toLocaleString('pt-BR')}</time>. Até esse horário, o botão carrega o cache sem consultar o Google News.</p>}
      <p className="text-xs">{result.fromCache ? 'Resultado carregado do cache do cliente.' : 'Resultado obtido do Google News RSS.'}</p>
      {(error || (result.nextRefreshAt && Date.parse(result.nextRefreshAt) <= Date.now())) && <p>Resultado anterior, possivelmente desatualizado. Use o botão para tentar atualizar; uma falha não confirma ausência de notícias.</p>}
    </div>}
    {!!result?.rows.length && <ul aria-label="Notícias encontradas" className="space-y-3">
      {result.rows.map((row, index) => <li key={`${row.url}-${index}`} className="rounded-xl border p-4 space-y-2">
        <h3 className="font-bold">{row.title}</h3>
        <p><time dateTime={row.publishedAt}>{publicationDate.format(new Date(row.publishedAt))}</time></p>
        <a href={row.url} target="_blank" rel="noopener noreferrer" className="text-primary underline">Abrir matéria</a>
      </li>)}
    </ul>}
  </article>;
}
