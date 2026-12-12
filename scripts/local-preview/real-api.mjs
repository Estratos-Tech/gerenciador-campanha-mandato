import { AsyncLocalStorage } from 'node:async_hooks';
import { createLocalInlabsCredentials } from './inlabs-credentials.mjs';
import { operatorPage } from './operator-page.mjs';

const dateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' });
const validDate = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
function period(data) {
  if (!validDate(data.start) || !validDate(data.end) || data.start > data.end || data.end > dateFormat.format(new Date()) || Date.parse(data.end) - Date.parse(data.start) > 31 * 86400000) throw Error('Selecione datas válidas, sem futuro, em um intervalo de até 31 dias.');
  return { start: data.start, end: data.end };
}
export function validateQuery(data) {
  if (!data || !['webNews', 'communication', 'votes', 'laws'].includes(data.action)) throw Error('Ação indisponível: somente consultas de leitura.');
  const out = { ...period(data), action: data.action };
  if (['webNews', 'communication'].includes(data.action)) {
    if (typeof data.name !== 'string' || !data.name.trim() || data.name.length > 200 || /["\u0000-\u001f\u007f]/.test(data.name)) throw Error('Informe um nome público ou expressão de pesquisa válido.');
    out.name = data.name.trim();
  }
  if (data.action === 'votes') {
    if (!['camara', 'senado'].includes(data.source)) throw Error('Selecione Câmara ou Senado.');
    out.source = data.source;
  }
  if (data.action === 'communication') {
    if (!['Todas as fontes', 'Câmara', 'Senado', 'STF'].includes(data.sourceFilter || 'Todas as fontes')) throw Error('Fonte inválida.');
    out.sourceFilter = data.sourceFilter || 'Todas as fontes';
    if (data.offset != null && (!Number.isSafeInteger(data.offset) || data.offset < 0 || data.offset > 10000)) throw Error('Página inválida.');
    out.offset = data.offset || 0;
    if (typeof data.snapshot === 'string' && data.snapshot.length <= 200) out.snapshot = data.snapshot;
  }
  return out;
}
export function validateCollection(data, sourceIds) {
  if (!data || !sourceIds.has(data.sourceId)) throw Error('Fonte não registrada.');
  if (!Array.isArray(data.terms) || !data.terms.length || data.terms.length > 50 || data.terms.some(term => typeof term !== 'string' || !term.trim() || term.length > 100 || /[\u0000-\u001f]/.test(term))) throw Error('Informe de 1 a 50 termos com até 100 caracteres.');
  return { ...period(data), sourceId: data.sourceId, terms: [...new Set(data.terms.map(term => term.trim()))] };
}
export function makeRestrictedFetch(nativeFetch, { kind, maxRequests = 500, timeoutMs = 150000 }) {
  const deadline = Date.now() + timeoutMs;
  let count = 0;
  return async (input, init = {}) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input.toString() : input.url);
    const method = (init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const official = /(?:^|\.)(?:gov|leg)\.br$/i.test(url.hostname);
    const news = url.hostname === 'news.google.com' && url.pathname === '/rss/search';
    if (url.protocol !== 'https:' || url.port || url.username || url.password ||
        !(kind === 'news' ? news && method === 'GET' : official && ['GET', 'HEAD', 'POST'].includes(method))) throw Error('Destino ou operação bloqueado no modo somente leitura.');
    const remaining = deadline - Date.now();
    if (remaining <= 0 || count >= maxRequests) throw Error('Orçamento da consulta atingido; cobertura parcial.');
    count++;
    const signals = [AbortSignal.timeout(Math.min(remaining, 20000))];
    if (init.signal) signals.push(init.signal);
    return nativeFetch(input, { ...init, redirect: init.redirect === 'manual' ? 'manual' : 'error', signal: AbortSignal.any(signals) });
  };
}

export function createLocalApi(backend, { origin = 'http://127.0.0.1:4175', loadBackend, credentials: configuredCredentials, authorizeResearch, fetcher = globalThis.fetch } = {}) {
  const base = new URL(origin);
  if (base.protocol !== 'http:' || base.hostname !== '127.0.0.1' || !base.port || Number(base.port) < 1024 || base.pathname !== '/' || base.search || base.hash || base.username || base.password) throw Error('Origem de prévia inválida.');
  const credentials = configuredCredentials || createLocalInlabsCredentials();
  const storage = new AsyncLocalStorage();
  const nativeFetch = fetcher;
  globalThis.fetch = (input, init) => {
    const transport = storage.getStore();
    if (!transport) return Promise.reject(Error('Rede fora de uma consulta autorizada foi bloqueada.'));
    return transport(input, init);
  };
  const run = (kind, work) => storage.run(makeRestrictedFetch(nativeFetch, { kind }), work);
  const ufs = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
  let runtime = typeof backend.createResearchSources === 'function' ? backend.createResearchSources({ getInlabsCredentials: credentials.get }) : null;
  let registry = new Map((runtime?.sources || backend.buildLegislativeSources(ufs).sources).map(source => [source.id, source]));
  const sourceUfs = typeof backend.legislativeStateSourceId === 'function' ? Object.fromEntries(ufs.map(uf => [backend.legislativeStateSourceId(uf), uf])) : {};
  let interactiveSearch = backend.createOfficialSourceSearch({ sources: [...registry.values()], sourceUfs });
  const trackingBusy = new Set();
  const send = (res, status, data) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(data)); };
  async function body(req) {
    if (!req.headers['content-type']?.startsWith('application/json')) throw Error('Envie JSON.');
    const parts = []; let size = 0;
    for await (const chunk of req) { size += chunk.length; if (size > 16000) throw Error('Consulta muito grande.'); parts.push(chunk); }
    return JSON.parse(Buffer.concat(parts).toString('utf8'));
  }
  const handler = async (req, res, next) => {
    const url = new URL(req.url, origin);
    if (!url.pathname.startsWith('/__preview/')) return next();
    if (req.headers.host !== base.host || req.headers.origin && req.headers.origin !== origin) return send(res, 403, { error: 'Origem não autorizada.' });
    if (!credentials.status().configured) runtime?.clearInlabsSession?.();
    try {
      if (req.method === 'GET' && url.pathname === '/__preview/operator') {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'");
        return res.end(operatorPage);
      }
      if (req.method === 'GET' && url.pathname === '/__preview/sources') return send(res, 200, { sources: [...registry.keys()] });
      if (req.method === 'GET' && url.pathname === '/__preview/inlabs-status') return send(res, 200, credentials.status());
      if (['/__preview/job', '/__preview/collect'].includes(url.pathname)) return send(res, 410, { error: 'Diagnóstico legado encerrado; use a consulta por temas, sem retenção de resultados.' });
      if (req.method !== 'POST') return send(res, 405, { error: 'Operação não permitida.' });
      if (req.headers.origin !== origin) return send(res, 403, { error: 'Consulta exige origem local.' });
      if (url.pathname === '/__preview/reload-backend') {
        if (typeof loadBackend !== 'function') return send(res, 405, { error: 'Recarga indisponível nesta instância.' });
        await body(req);
        const next = await loadBackend();
        const nextRuntime = next.createResearchSources({ getInlabsCredentials: credentials.get });
        const nextRegistry = new Map(nextRuntime.sources.map(source => [source.id, source]));
        const nextSearch = next.createOfficialSourceSearch({ sources: [...nextRegistry.values()], sourceUfs });
        runtime?.clearInlabsSession?.();
        interactiveSearch.dispose?.();
        backend = next; runtime = nextRuntime; registry = nextRegistry; interactiveSearch = nextSearch;
        return send(res, 200, { reloaded: true, ...credentials.status() });
      }
      if (url.pathname === '/__preview/inlabs-index') {
        const input = await body(req);
        if (!validDate(input.date) || input.date > dateFormat.format(new Date()) || !runtime?.inspectInlabsIndex) throw Error('Data ou diagnóstico INLABS indisponível.');
        const index = await run('official', () => runtime.inspectInlabsIndex(input.date));
        const html = index.bytes.toString('utf8');
        const files = new Set(), linkQueryKeys = new Set();
        for (const match of html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/gi)) {
          try {
            const url = new URL(match[1].replaceAll('&amp;', '&'), index.url);
            if (url.origin !== 'https://inlabs.in.gov.br' || url.username || url.password) continue;
            for (const key of url.searchParams.keys()) if (/^[a-z_]{1,30}$/i.test(key)) linkQueryKeys.add(key);
            const file = url.searchParams.get('dl');
            if (url.searchParams.get('p') === input.date && typeof file === 'string') {
              const zip = file.startsWith(input.date + '-') && /^DO[123]E?\.zip$/i.test(file.slice(11));
              const prefix = input.date.replaceAll('-', '_') + '_ASSINADO_';
              const pdf = file.startsWith(prefix) && /^do[123](?:_extra(?:_[A-Z])?)?\.pdf$/i.test(file.slice(prefix.length));
              if (zip || pdf) files.add(file);
            }
          } catch { /* Metadata inspection never forwards an arbitrary link. */ }
        }
        return send(res, 200, { date: index.date, capturedAt: index.capturedAt, contentSha256: index.contentSha256,
          files: [...files], tableCount: [...html.matchAll(/<table\b/gi)].length,
          tableRowCount: [...html.matchAll(/<tr\b/gi)].length, linkQueryKeys: [...linkQueryKeys],
          loginFormPresent: /<form\b[^>]*action\s*=\s*["'][^"']*logar\.php/i.test(html) });
      }
      if (url.pathname === '/__preview/inlabs-configure') {
        try {
          const input = await body(req);
          runtime?.clearInlabsSession?.();
          if (input.clear === true) await credentials.clear(); else await credentials.configure(input);
          return send(res, 200, credentials.status());
        } catch {
          await credentials.clear(); runtime?.clearInlabsSession?.();
          return send(res, 400, { error: 'Não foi possível configurar o acesso local ao INLABS.' });
        }
      }
      if (url.pathname === '/__preview/research') {
        const data = await body(req);
        if (data.action !== 'legislativeResearch' || !['officialSources', 'officialSearch', 'officialPage', 'officialClose', 'topicNews', 'propositionSearch', 'propositionDetail'].includes(data.researchAction)) throw Error('Somente consultas de leitura são permitidas.');
        const owner = authorizeResearch ? await authorizeResearch(req, data) : 'local-preview:visitor';
        if (data.researchAction === 'propositionSearch' || data.researchAction === 'propositionDetail') {
          if (trackingBusy.has(owner) || trackingBusy.size >= 4) throw Error('Aguarde a leitura legislativa em andamento e tente novamente.');
          trackingBusy.add(owner);
          try {
            const result = await run('official', () => data.researchAction === 'propositionSearch' ? backend.searchLegislativePropositions(data) : backend.readLegislativeProposition(data));
            if (authorizeResearch && await authorizeResearch(req, data) !== owner) throw Object.assign(Error('A sessão mudou durante a consulta.'), { httpStatus: 403 });
            return send(res, 200, result);
          } finally { trackingBusy.delete(owner); }
        }
        const news = data.researchAction === 'topicNews';
        const input = news ? validateQuery({ action: 'webNews', name: data.topic, start: data.start, end: data.end }) : null;
        const result = news ? await run('news', () => backend.webNewsQuery({ start: input.start, end: input.end, identity: { name: input.name } }))
          : data.researchAction === 'officialSources' ? interactiveSearch.list()
          : data.researchAction === 'officialClose' ? await interactiveSearch.close(owner, data.cursor)
          : data.researchAction === 'officialPage' ? await interactiveSearch.page(owner, data.cursor, data.page)
            : await run('official', () => interactiveSearch.query(owner, data));
        if (authorizeResearch && data.researchAction !== 'officialClose') {
          try { if (await authorizeResearch(req, data) !== owner) throw Object.assign(Error('A sessão mudou durante a consulta.'), { httpStatus: 403 }); }
          catch (error) { if (result.queryId) await interactiveSearch.close(owner, result.queryId); throw error; }
        }
        return send(res, 200, news ? { ...result, fromCache: false, stale: false, nextRefreshAt: '', mode: 'topic-news-read-only' } : result);
      }
      if (url.pathname === '/__preview/query') {
        const data = validateQuery(await body(req));
        const news = data.action === 'webNews';
        const result = await run(news ? 'news' : 'official', () => news ? backend.webNewsQuery({ start: data.start, end: data.end, identity: { name: data.name } }) : backend.contentQuery(data));
        return send(res, 200, { ...result, mode: 'real-read-only', ...(news ? { fromCache: false, stale: false, nextRefreshAt: new Date().toISOString() } : {}) });
      }
      return send(res, 404, { error: 'Rota de leitura não encontrada.' });
    } catch (error) { return send(res, [401, 403].includes(error.httpStatus) ? error.httpStatus : 400, { error: String(error.message || 'Falha na consulta.').slice(0, 1500) }); }
  };
  return Object.assign(handler, { withOfficialRead: work => run('official', work) });
}
