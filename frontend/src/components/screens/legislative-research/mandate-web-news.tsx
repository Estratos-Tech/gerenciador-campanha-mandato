import { SpatialButton } from '@/design-system';
import { PaginatedList } from './PaginatedList';
import { useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
type MandatePublicQuery = (data: Record<string, unknown>) => Promise<{ data: any }>;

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

export function MandateWebNews({ name, tenantId, publicQuery, freshOnly = false }: {
  name: string; tenantId?: string; publicQuery: MandatePublicQuery; freshOnly?: boolean;
}) {
  const [start, setStart] = useState(day(-30));
  const [end, setEnd] = useState(day());
  const [result, setResult] = useState<WebNewsResult | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const generation = useRef(0);
  const copyAttempt = useRef(0);
  const [copyFeedback, setCopyFeedback] = useState<{ index: number; status: 'pending' | 'success' | 'error'; message: string } | null>(null);
  useEffect(() => {
    generation.current++;
    setCopyFeedback(null);
    setResult(null); setError(''); setLoading(false);
    return () => { generation.current++; };
  }, [name, tenantId]);
  async function search() {
    const current = ++generation.current;
    setCopyFeedback(null);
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
  function reset() { generation.current++; setCopyFeedback(null); setResult(null); setError(''); setLoading(false); }
  async function copyLink(row: WebNewsRow, index: number) {
    const current = generation.current;
    const attempt = ++copyAttempt.current;
    const isCurrent = () => generation.current === current && copyAttempt.current === attempt;
    setCopyFeedback({ index, status: 'pending', message: 'Copiando link…' });
    try {
      if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
        setCopyFeedback({ index, status: 'error', message: 'Cópia indisponível neste navegador. Copie o endereço pelo link do título.' });
        return;
      }
      await navigator.clipboard.writeText(row.url);
      if (isCurrent()) setCopyFeedback({ index, status: 'success', message: 'Link copiado para compartilhar.' });
    } catch {
      if (isCurrent()) setCopyFeedback({ index, status: 'error', message: 'Não foi possível copiar o link. Verifique a permissão da área de transferência ou copie o endereço pelo link do título.' });
    }
  }
  return <div className="space-y-6" aria-busy={loading}>
    <header>
      <p className="eyebrow">{freshOnly ? 'Temas escolhidos por você' : 'Voz do mandato'}</p>
      <h2 className="mt-2 font-headline text-headline-md">Notícias na web</h2>
      <p className="mt-3">Notícias sobre <strong>{name || (freshOnly ? 'tema não informado' : 'parlamentar não cadastrado')}</strong> no Google News RSS, separadas das fontes oficiais.</p>
    </header>
    <article className="rounded-lg border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface/75 dark:bg-dark-surface/75 shadow-soft-premium p-6 space-y-4">
      <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); void search(); }}>
        <label>De<input required disabled={loading} aria-label="Notícias na web: data inicial" className="legislative-field mt-2 dark:[color-scheme:dark]" type="date" value={start} onInput={e => { setStart(e.currentTarget.value); reset(); }} onChange={e => { setStart(e.target.value); reset(); }} /></label>
        <label>Até<input required disabled={loading} aria-label="Notícias na web: data final" className="legislative-field mt-2 dark:[color-scheme:dark]" type="date" min={start} value={end} onInput={e => { setEnd(e.currentTarget.value); reset(); }} onChange={e => { setEnd(e.target.value); reset(); }} /></label>
        <SpatialButton variant="primary" disabled={loading || !name || !start || !end} className="rounded-full border bg-light-primary dark:bg-dark-primary px-5 py-3 font-bold text-light-on-primary dark:text-dark-on-primary disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" type="submit">{freshOnly ? 'Pesquisar notícias sobre o tema' : 'Buscar notícias / carregar cache'}</SpatialButton>
      </form>
      <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Até 32 dias por consulta, incluindo a data final. Somente título, data e link do Google News RSS, sem acesso ao conteúdo dos artigos. Cobertura limitada e sujeita a homônimos; não confirma menções no conteúdo.</p>
      <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{freshOnly ? 'Cada solicitação consulta o RSS pelo tema escolhido, sem cache persistente. Nenhuma notícia é enviada por e-mail e o link pode ser intermediário do RSS.' : 'A mesma pesquisa usa cache por 30 minutos após o sucesso; recarregar a página não reinicia o prazo. Outro período permite nova pesquisa. A identidade é confirmada pelo cadastro do cliente no servidor; o link pode ser intermediário do RSS.'}</p>
    </article>
    {loading && <p role="status">Consultando Google News RSS…</p>}
    {error && <p role="alert" className="text-light-error dark:text-dark-error">{error}</p>}
    {result && <div role="status">
      <p>{result.rows.length ? `Consulta concluída: ${result.rows.length} notícias recuperadas.` : result.count ? 'Consulta concluída: nenhum item com título, data e link válidos para exibir. Isso não comprova ausência de notícias.' : 'Consulta concluída: nenhum item retornado pelo RSS neste período. Isso não comprova ausência de notícias.'}</p>
      <p className="text-xs">Atualizado em <time dateTime={result.checkedAt}>{new Date(result.checkedAt).toLocaleString('pt-BR')}</time></p>
      {result.nextRefreshAt && <p className="text-xs">Próxima consulta externa disponível em <time dateTime={result.nextRefreshAt}>{new Date(result.nextRefreshAt).toLocaleString('pt-BR')}</time>. Até esse horário, o botão carrega o cache sem consultar o Google News.</p>}
      <p className="text-xs">{result.fromCache ? 'Resultado carregado do cache do cliente.' : 'Resultado obtido do Google News RSS.'}</p>
      {(error || (result.nextRefreshAt && Date.parse(result.nextRefreshAt) <= Date.now())) && <p>Resultado anterior, possivelmente desatualizado. Use o botão para tentar atualizar; uma falha não confirma ausência de notícias.</p>}
    </div>}
    {!!result?.rows.length && <PaginatedList key={result.checkedAt} items={result.rows} label="Páginas de notícias">{(rows, offset) => <ul aria-label="Notícias encontradas" className="space-y-3">
      {rows.map((row, localIndex) => { const index = offset + localIndex; return <li key={`${row.url}-${index}`} className="rounded-lg border border-light-outline-variant bg-light-surface/75 p-gutter-md shadow-soft-premium dark:border-dark-outline-variant dark:bg-dark-surface/75 space-y-2">
        <div className="flex items-start gap-3">
          <h3 className="min-w-0 flex-1 font-bold">
            <a href={row.url} target="_blank" rel="noopener noreferrer" className="text-light-primary dark:text-dark-primary underline break-words focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
              {row.title}<ExternalLink aria-hidden="true" className="ml-1 inline-block size-4 align-baseline" />
            </a>
          </h3>
          <SpatialButton variant="outline" type="button" title={`Copiar link para compartilhar: ${row.title}`} aria-label={`Copiar link para compartilhar: ${row.title}`}
            disabled={loading || (copyFeedback?.index === index && copyFeedback.status === 'pending')}
            className="shrink-0 rounded-full border p-2 text-light-primary dark:text-dark-primary disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            onClick={() => { void copyLink(row, index); }}>
            {copyFeedback?.index === index && copyFeedback.status === 'success' ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
          </SpatialButton>
        </div>
        <p><time dateTime={row.publishedAt}>{publicationDate.format(new Date(row.publishedAt))}</time></p>
        <p role="status" className="text-sm">{copyFeedback?.index === index ? copyFeedback.message : ''}</p>
      </li>; })}
    </ul>}</PaginatedList>}
  </div>;
}
