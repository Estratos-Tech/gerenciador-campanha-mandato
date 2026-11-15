import { createHash } from 'node:crypto';
import { load } from 'cheerio';

export type ShorthandNote = {
  id: string; source: 'camara' | 'senado'; date: string;
  title: string; url: string; text: string;
  contextBefore?: string;
  eventId?: string;
  part?: number;
};
type Source = ShorthandNote['source'];
export type Result = { notes: ShorthandNote[]; events: { id: string; complete: boolean }[];
  status: 'ok' | 'partial' | 'error'; message: string };
type Event = { id: string; title: string; url: string; realized: boolean };
// Bounds apply to each invocation, never silently discard text or events.
export const SHORTHAND_LIMITS = Object.freeze({ timeoutMs: 30000, dayTimeoutMs: 240000,
  responseBytes: 20000000, totalTextChars: 20000000, pages: 100, events: 500, textChars: 150000, redirects: 3 });
const CAMARA = 'https://dadosabertos.camara.leg.br/api/v2/eventos';
const SENADO = 'https://legis.senado.leg.br/dadosabertos';
const hosts = new Set(['dadosabertos.camara.leg.br', 'escriba.camara.leg.br', 'legis.senado.leg.br']);

export function validateShorthandUrl(value: string): URL {
  const u = new URL(value);
  if (u.protocol !== 'https:' || !hosts.has(u.hostname) || u.username || u.password || u.port) {
    throw new Error('Link não permitido (HTTPS e host oficial exigidos)');
  }
  return u;
}
function object(value: unknown): Record<string, any> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Objeto oficial inválido');
  return value as Record<string, any>;
}
function list(value: unknown): any[] {
  if (value == null || value === '') return [];
  return Array.isArray(value) ? value : [object(value)];
}
function numeric(value: unknown): string {
  if (!/^\d+$/.test(String(value))) throw new Error('ID de evento inválido');
  return String(value);
}
function validDay(day: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number(day.slice(0, 4)) >= 1000 &&
    Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
}

async function request(url: string, deadline: number): Promise<string> {
  const controller = new AbortController();
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new Error('Limite de duração do dia: 240000 ms');
  const timer = setTimeout(() => controller.abort(), Math.min(remaining, SHORTHAND_LIMITS.timeoutMs));
  try {
    for (let redirects = 0; ; redirects++) {
      validateShorthandUrl(url);
      // Escriba returns HTTP 403 for Node's default undici agent. Identify the collector honestly.
      const response = await fetch(url, { headers: { Accept: 'application/json, text/html;q=0.9',
        'User-Agent': 'ShorthandCollector/1.0 (official legislative transcripts)' },
        signal: controller.signal, redirect: 'manual' });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location');
        await response.body?.cancel();
        if (!location || redirects >= SHORTHAND_LIMITS.redirects) throw new Error('Limite de redirects: 3');
        const next = validateShorthandUrl(new URL(location, url).href);
        if (next.host !== new URL(url).host) throw new Error('Redirect entre hosts não permitido');
        url = next.href;
        continue;
      }
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`HTTP ${response.status}`);
      }
      if (!response.body) throw new Error('Resposta sem corpo');
      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8', { fatal: true });
      let bytes = 0; let text = '';
      try {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          bytes += chunk.value.byteLength;
          if (bytes > SHORTHAND_LIMITS.responseBytes) throw new Error('Limite de resposta: 20000000 bytes');
          text += decoder.decode(chunk.value, { stream: true });
        }
        return text + decoder.decode();
      } catch (error) {
        await reader.cancel().catch(() => undefined);
        throw error;
      } finally { reader.releaseLock(); }
    }
  } catch (error) {
    if (controller.signal.aborted) throw new Error('Timeout HTTP/dia (30000/240000 ms)');
    throw error;
  } finally { clearTimeout(timer); }
}

/** Escriba's transcript cells, not the speaker index, agenda or video links. */
export function parseCamaraTranscript(html: string): string {
  const $ = load(html);
  $('script, style, .localPlayer').remove();
  const cells = $('td.justificado');
  if (!cells.length) throw new Error('Íntegra Escriba ausente: td.justificado não encontrado');
  cells.find('br').replaceWith('\n');
  cells.find('div, p').each((_i, element) => { $(element).append('\n'); });
  const text = cells.toArray().map(element => $(element).text().trim()).join('\n\n').trim();
  if (!text) throw new Error('Íntegra Escriba vazia');
  return text;
}

/** Each quarto.texto already contains ALL speakers and interruptions. Do not use itens as speeches. */
export function parseSenadoTranscript(payload: unknown, day: string): { text: string; warnings: string[] } {
  const notes = object(object(payload).notasTaquigraficas);
  if (typeof notes.data !== 'string' || notes.data.slice(0, 10) !== day) throw new Error('Data das notas diverge do dia solicitado');
  const quarters = list(notes.quartos);
  if (!quarters.length) throw new Error('Notas sem quartos textuais publicados');
  const warnings: string[] = [];
  const seen = new Set<string>();
  const sorted = quarters.map(q => object(q)).sort((a, b) => Number(a.sequencia) - Number(b.sequencia));
  for (const q of sorted) {
    if (!Number.isFinite(Number(q.sequencia)) || seen.has(String(q.sequencia))) throw new Error('Sequência de quartos inválida/duplicada');
    seen.add(String(q.sequencia));
    if (typeof q.texto !== 'string' || !q.texto.trim()) throw new Error('Quarto sem íntegra textual');
    if (String(q.etapa) !== '3') warnings.push(`Quarto ${q.codigo ?? q.sequencia}: etapa ${q.etapa ?? 'desconhecida'}, não final`);
  }
  for (const key of ['codigoEncontroAnterior', 'codigoEncontroContinuacao']) {
    const id = notes.dadosSessao?.[key];
    if (id && String(id) !== '0') warnings.push(`Sessão encadeada (${key}=${id}); íntegra adicional não coletada`);
  }
  return { text: sorted.map(q => q.texto).join('\n\n'), warnings };
}

export function splitShorthandNote(note: Omit<ShorthandNote, 'id'>, eventId: string): ShorthandNote[] {
  const parts: ShorthandNote[] = [];
  for (let start = 0, part = 1; start < note.text.length; part++) {
    let end = Math.min(start + SHORTHAND_LIMITS.textChars, note.text.length);
    if (end < note.text.length) {
      // Prefer a paragraph/word boundary near the limit rather than cutting a keyword.
      const tail = note.text.slice(Math.max(start, end - 5000), end);
      const paragraph = tail.lastIndexOf('\n\n');
      const whitespace = [...tail.matchAll(/\s+/gu)].pop();
      const boundary = paragraph >= 0 ? paragraph + 2 : whitespace ? whitespace.index! + whitespace[0].length : -1;
      if (boundary > 0) end = Math.max(start, end - 5000) + boundary;
    }
    // Do not split a UTF-16 surrogate pair.
    if (end < note.text.length && /[\uD800-\uDBFF]/.test(note.text[end - 1])) end--;
    const id = createHash('sha256').update(`${note.source}:${eventId}:part:${part}`).digest('hex');
    parts.push({ ...note, id, eventId, part, text: note.text.slice(start, end),
      ...(start ? { contextBefore: note.text.slice(Math.max(0, start - 500), start) } : {}) });
    start = end;
  }
  return parts;
}

export async function collectShorthandDay(source: Source, day: string): Promise<Result> {
  const notes: ShorthandNote[] = [];
  const outcomes = new Map<string, { id: string; complete: boolean }>();
  if (!['camara', 'senado'].includes(source) || !validDay(day)) {
    return { notes, events: [], status: 'error', message: 'Fonte inválida ou dia inválido; esperado camara|senado e AAAA-MM-DD válido.' };
  }
  const deadline = Date.now() + SHORTHAND_LIMITS.dayTimeoutMs;
  const warnings: string[] = [];
  const events = new Map<string, Event>();
  let inventories = 0;
  const json = async (url: string) => JSON.parse(await request(url, deadline));
  const add = (event: Event) => {
    const previous = events.get(event.id);
    if (previous) {
      previous.realized = previous.realized && event.realized;
      return;
    }
    if (events.size >= SHORTHAND_LIMITS.events) throw new Error('Limite de eventos/dia: 500');
    events.set(event.id, event);
    outcomes.set(event.id, { id: event.id, complete: false });
  };
  const report = (where: string, error: unknown) => warnings.push(`${where}: ${error instanceof Error ? error.message : String(error)}`);
  if (source === 'camara') {
    try {
      let complete = false;
      const seenPages = new Set<string>();
      for (let page = 1; page <= SHORTHAND_LIMITS.pages; page++) {
        const data = object(await json(`${CAMARA}?dataInicio=${day}&dataFim=${day}&itens=100&pagina=${page}&ordem=ASC&ordenarPor=id`));
        if (!Array.isArray(data.dados) || !Array.isArray(data.links)) throw new Error('Listagem de eventos inválida');
        const signature = JSON.stringify(data.dados.map((e: any) => e.id));
        if (data.dados.length && seenPages.has(signature)) throw new Error('Página de eventos repetida');
        seenPages.add(signature);
        for (const item of data.dados) {
          const e = object(item);
          if (typeof e.dataHoraInicio !== 'string' || e.dataHoraInicio.slice(0, 10) !== day) throw new Error('Evento fora do dia solicitado');
          if (/cancelad|não realizad/i.test(String(e.situacao))) continue;
          const id = numeric(e.id);
          add({ id, realized: true, title: `${e.descricaoTipo ?? 'Evento'} — ${e.descricao ?? id}`,
            url: `https://escriba.camara.leg.br/escriba-servicosweb/html/${id}` });
        }
        const next = data.links.filter((l: any) => l.rel === 'next');
        if (next.length > 1) throw new Error('Paginação ambígua');
        if (!next.length) {
          const last = data.links.find((l: any) => l.rel === 'last');
          if (last) {
            const u = validateShorthandUrl(last.href);
            if (Number(u.searchParams.get('pagina')) > page) throw new Error('Paginação incompleta: next ausente');
          } else if (data.dados.length >= 100) throw new Error('Página cheia sem metadados de continuação');
          complete = true; break;
        }
        const u = validateShorthandUrl(next[0].href);
        if (u.origin + u.pathname !== CAMARA || u.searchParams.get('dataInicio') !== day ||
            u.searchParams.get('dataFim') !== day || Number(u.searchParams.get('pagina')) !== page + 1) {
          throw new Error('Link de paginação inválido ou fora do dia');
        }
      }
      if (!complete) throw new Error('Limite de páginas: 100');
      inventories++;
    } catch (error) { report('Agenda Câmara', error); }
  } else {
    const compact = day.replace(/-/g, '');
    for (const kind of ['sessao', 'reuniao'] as const) {
      try {
        const data = object(await json(kind === 'sessao' ? `${SENADO}/plenario/agenda/mes/${compact}?v=2` : `${SENADO}/comissao/agenda/${compact}?v=2`));
        const root = object(data[kind === 'sessao' ? 'AgendaPlenario' : 'AgendaReuniao']);
        const container = root[kind === 'sessao' ? 'Sessoes' : 'reunioes'];
        // Verified HTTP 200 for 2024-12-31: AgendaPlenario omits Sessoes entirely.
        // Require the official v2 metadata to distinguish that from a broken schema.
        if (!Object.prototype.hasOwnProperty.call(root, kind === 'sessao' ? 'Sessoes' : 'reunioes')) {
          const meta = root.Metadados;
          if (kind !== 'sessao' || String(meta?.VersaoServico) !== '2' ||
              typeof meta?.Versao !== 'string' || typeof meta?.DescricaoDataSet !== 'string') {
            throw new Error('Agenda sem lista de eventos');
          }
        }
        let rows: unknown[] = [];
        // Only the fixture-backed omitted plenary list and empty-string containers
        // represent emptiness without an explicit event array.
        if (Object.prototype.hasOwnProperty.call(root, kind === 'sessao' ? 'Sessoes' : 'reunioes') && container !== '') {
          const agenda = object(container);
          const key = kind === 'sessao' ? 'Sessao' : 'reuniao';
          if (!Object.prototype.hasOwnProperty.call(agenda, key)) throw new Error(`Agenda sem lista de eventos: ${key}`);
          const value = agenda[key];
          rows = Array.isArray(value) ? value : [object(value)];
        }
        for (const row of rows) {
          const e = object(row);
          const date = kind === 'sessao' ? e.Data : e.dataInicio;
          if (typeof date !== 'string') throw new Error('Evento sem data');
          if (date.slice(0, 10) !== day) continue;
          if (/cancelad|não realizad/i.test(String(kind === 'sessao' ? e.SituacaoSessao : e.situacao))) continue;
          const realized = kind === 'sessao' ? e.Realizada?.Status === 'Sim' : String(e.realizada) === 'true';
          if (!realized) {
            warnings.push(`Evento Senado ${kind} ${e.CodigoSessao ?? e.codigo}: realização não confirmada; notas podem estar incompletas`);
          }
          const id = numeric(kind === 'sessao' ? e.CodigoSessao : e.codigo);
          add({ id: `${kind}-${id}`, realized, title: String(kind === 'sessao' ? `${e.NumeroSessao ?? ''} ${e.TipoSessao ?? 'Sessão'}` : e.titulo ?? e.descricao ?? 'Reunião de comissão'),
            url: `${SENADO}/taquigrafia/notas/${kind}/${id}?v=1` });
        }
        inventories++;
      } catch (error) { report(`Agenda Senado ${kind}`, error); }
    }
  }
  let totalTextChars = 0;
  for (const e of events.values()) {
    if (Date.now() >= deadline) { warnings.push('Limite de duração do dia: 240000 ms; eventos restantes não coletados'); break; }
    try {
      const body = await request(e.url, deadline);
      let text: string;
      let warningFree = true;
      if (source === 'camara') text = parseCamaraTranscript(body);
      else {
        const parsed = parseSenadoTranscript(JSON.parse(body), day);
        text = parsed.text;
        warningFree = parsed.warnings.length === 0;
        warnings.push(...parsed.warnings.map(w => `${e.id}: ${w}`));
      }
      if (totalTextChars + text.length > SHORTHAND_LIMITS.totalTextChars) {
        warnings.push('Limite de texto do dia: 20000000 caracteres; este evento e os restantes não foram coletados');
        break;
      }
      totalTextChars += text.length;
      notes.push(...splitShorthandNote({ source, date: day, title: e.title.trim().slice(0, 1000), url: e.url, text }, e.id));
      outcomes.get(e.id)!.complete = e.realized && warningFree;
    } catch (error) { report(`Notas ${e.id}`, error); }
  }
  const status: Result['status'] = warnings.length ? (notes.length || inventories ? 'partial' : 'error') : 'ok';
  return { notes, events: [...outcomes.values()], status, message: `Escopo: plenário e comissões${source === 'senado' ? ' do Senado/Congresso' : ' da Câmara (eventos da API v2)'}; ${day}; ${events.size} eventos, ${notes.length} partes textuais. Limites: 100 páginas, 500 eventos, 30s/HTTP, 240s/dia, 20MB/resposta, 20000000 caracteres/dia; partes ≤150000 caracteres, sem truncamento dos eventos coletados. ${warnings.length ? `Avisos: ${warnings.join('; ')}` : 'Sem falhas detectadas; ausência de eventos não garante publicação futura de notas.'}` };
}
