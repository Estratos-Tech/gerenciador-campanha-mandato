import { load } from 'cheerio';
import { rtfSpeechText } from './mandate-speech-text';
import { XMLParser } from 'fast-xml-parser';
import { createHash } from 'node:crypto';
const C = 'https://dadosabertos.camara.leg.br/api/v2';
const L = 'https://www.camara.leg.br/SitCamaraWS/SessoesReunioes.asmx';
const S = 'https://legis.senado.leg.br/dadosabertos';
const xml = new XMLParser({ parseTagValue: false, ignoreAttributes: true });
const arr = (v: any): any[] => v == null ? [] : Array.isArray(v) ? v : [v];
export const speechName = (v: unknown) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/^(?:dr|dra|doutor|doutora|deputado|deputada|senador|senadora)\s+/, '');
export const hasMention = (text: string, name: string) => speechName(name).length >= 5 && (` ${speechName(text)} `).includes(` ${speechName(name)} `);
export function plainText(html: string) {
  const $ = load(html);
  $('script,style,noscript').remove();
  $('br').replaceWith('\n');
  $('p,div,tr').append('\n');
  return $.root().text().replace(/[ \t]+/g, ' ').replace(/\n\s*\n/g, '\n').trim();
}
export function decodeSpeechXml(raw: string) {
  const b64 = xml.parse(raw)?.sessao?.discursoRTFBase64;
  if (!b64) throw Error('Inteiro teor ausente');
  const b = Buffer.from(String(b64), 'base64');
  const utf8 = b.toString('utf8');
  const html = utf8.includes('\ufffd') ? new TextDecoder('windows-1252').decode(b) : utf8;
  return /^\{\\rtf/.test(html) ? rtfSpeechText(html) : plainText(html);
}
export function restSpeechText(value: unknown) {
  let text = String(value || '');
  if (/^[A-Za-z0-9+/=\r\n]+$/.test(text) && text.length >= 16) {
    const buffer = Buffer.from(text, 'base64');
    const decoded = new TextDecoder('windows-1252').decode(buffer);
    if (/^\{\\rtf/.test(decoded)) return rtfSpeechText(decoded);
    const utf8 = buffer.toString('utf8');
    if (/^\s*</.test(utf8)) text = utf8;
  }
  return /^\{\\rtf/.test(text) ? rtfSpeechText(text) : plainText(text);
}
const cache = new Map<string, { until: number; value: string; totalPages: number }>();
const pending = new Map<string, Promise<string>>();
export function sourceError(error: any): string {
  const code = error?.cause?.code || error?.code;
  if (code === 'CERT_HAS_EXPIRED') return 'Certificado HTTPS da fonte oficial vencido. A conexão não foi aceita por segurança.';
  if (['UNABLE_TO_VERIFY_LEAF_SIGNATURE','CERT_SIGNATURE_FAILURE','DEPTH_ZERO_SELF_SIGNED_CERT'].includes(code)) return 'Certificado HTTPS da fonte oficial inválido. A conexão não foi aceita por segurança.';
  if (error?.name === 'TimeoutError' || error?.name === 'AbortError' || code === 'UND_ERR_CONNECT_TIMEOUT') return 'A fonte oficial excedeu o tempo de resposta. Tente novamente.';
  return error?.message === 'fetch failed' ? 'Falha de conexão com a fonte oficial.' : String(error?.message || 'Fonte indisponível.');
}
async function read(url: string) {
  const hit = cache.get(url);
  if (hit && hit.until > Date.now()) return hit.value;
  if (pending.has(url)) return pending.get(url)!;
  const request = (async () => {
    let last: any;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { Accept: 'application/json,text/html,application/xml,text/plain,*/*' } });
        if (!r.ok) {
          if (attempt === 0 && [429,502,503,504].includes(r.status)) { await r.body?.cancel(); continue; }
          throw Error(`Fonte oficial HTTP ${r.status}`);
        }
        const value = await r.text();
        if (cache.size > 300 || [...cache.values()].reduce((n, v) => n + v.value.length, 0) + value.length > 20000000) cache.clear();
        cache.set(url, { until: Date.now() + 300000, value, totalPages: Number(r.headers.get('x-wp-totalpages') || 0) });
        return value;
      } catch (e: any) {
        last = e;
        // Never bypass TLS validation or retry certificate errors.
        if (e?.cause?.code?.includes('CERT') || attempt > 0) throw Error(sourceError(e));
      }
    }
    throw Error(sourceError(last));
  })();
  pending.set(url, request);
  try { return await request; } finally { pending.delete(url); }
}
async function pages(path: string) {
  const rows: any[] = [];
  for (let page = 1; page <= 40; page++) {
    const u = new URL(C + path); u.searchParams.set('pagina', String(page)); u.searchParams.set('itens', '100');
    const r = JSON.parse(await read(u.href));
    if (!Array.isArray(r.dados)) throw Error('Resposta da Câmara não reconhecida');
    rows.push(...r.dados);
    if (!r.links?.some((l: any) => l.rel === 'next')) return rows;
  }
  throw Error('Período extenso: reduza o intervalo para completar a leitura.');
}
function excerpt(text: string, name: string) {
  const p = speechName(text).indexOf(speechName(name));
  return text.slice(Math.max(0, p - 180), Math.max(0, p - 180) + 1100);
}
export function noteSections(html: string) {
  const sections: { author: string; deputyId: string; anchor: string; text: string }[] = [];
  let current: typeof sections[number] | undefined;
  for (const match of html.matchAll(/<div\b[^>]*class=["']principalStyle["'][^>]*>([\s\S]*?)<\/div>/gi)) {
    const part = match[1], text = plainText(part);
    const head = text.match(/^(?:O SR\.|A SRA\.)\s+(.+?)\s*(?:\(| - )/i);
    if (head) {
      let author = head[1].trim();
      if (/^(PRESIDENTE|PRESIDENTA|RELATOR)/i.test(author)) author = text.match(/\(([^.()]+)\./)?.[1]?.trim() || author;
      current = { author, deputyId: part.match(/dep_Detalhe\.asp\?id=(\d+)/i)?.[1] || '', anchor: part.match(/name=["'](\d+)["']/)?.[1] || '', text };
      sections.push(current);
    } else if (current) current.text += '\n' + text;
  }
  return sections;
}
export function senateNoteSections(raw: string) {
  const data = JSON.parse(raw)?.notasTaquigraficas;
  if (!data || !Array.isArray(data.quartos)) throw Error('Notas taquigráficas do Senado em formato não reconhecido.');
  const sections: {id:string; author:string; text:string}[] = [];
  let current: typeof sections[number] | undefined;
  for (const quarter of data.quartos) {
    const authors = [...new Set(arr(quarter.itens).map(i=>String(i.nomeOrador || '').trim()).filter(Boolean))];
    for (const [index, fragment] of String(quarter.texto || '').split(/(?=(?:^|\n)(?:O SR\.|A SRA\.))/).entries()) {
      if (!fragment.trim()) continue;
      const header = fragment.trim().match(/^(?:O SR\.|A SRA\.)\s+([^\n]+?)\s+[–—-]\s/);
      const named = header ? (/^(?:PRESIDENTE|PRESIDENTA|RELATOR|RELATORA)\b/.test(header[1]) ? header[1].match(/\(([^.()]+)/)?.[1] : header[1].split('(')[0])?.trim() : '';
      const author = named || (authors.length === 1 ? authors[0] : current?.author) || 'Orador não identificado';
      if (current && speechName(current.author) === speechName(author)) current.text += '\n' + fragment.trim();
      else { current = {id:`${quarter.codigo}-${index}`,author,text:fragment.trim()}; sections.push(current); }
    }
  }
  if (!sections.length) throw Error('O Senado ainda não disponibilizou o texto destas notas taquigráficas.');
  return sections;
}
async function senateMeetings(data: any) {
  const rows: any[] = [];
  const day = 86400000, end = Date.parse(data.end + 'T00:00:00Z');
  for (let start = Date.parse(data.start + 'T00:00:00Z'); start <= end; start += 30 * day) {
    const date = (value:number)=>new Date(value).toISOString().slice(0,10).replaceAll('-','');
    const result = JSON.parse(await read(`${S}/comissao/agenda/${date(start)}/${date(Math.min(end,start+29*day))}.json`));
    if (!result.AgendaReuniao) throw Error('Agenda das comissões do Senado em formato não reconhecido.');
    rows.push(...arr(result.AgendaReuniao.reunioes?.reuniao).filter(r=>(r.realizada===true || r.realizada==='true') && r.secreta!==true && r.secreta!=='true'));
  }
  return [...new Map(rows.map(row=>[String(row.codigo),row])).values()];
}
export async function stfCommunication(data: any, name: string) {
  const rows: any[] = [];
  let totalPages = 1;
  for (let page = 1; page <= totalPages; page++) {
    const url = new URL('https://noticias.stf.jus.br/wp-json/wp/v2/postsnoticias');
    url.search = new URLSearchParams({ search: speechName(name), after: data.start + 'T00:00:00', before: data.end + 'T23:59:59', per_page: '100', page: String(page), _fields: 'id,date,link,title,content,excerpt' }).toString();
    const posts = JSON.parse(await read(url.href));
    if (!Array.isArray(posts)) throw Error('Resposta de notícias do STF não reconhecida.');
    totalPages = cache.get(url.href)?.totalPages || 1;
    if (totalPages > 20) throw Error('Mais de 20 páginas de notícias do STF: reduza o período para completar a consulta.');
    for (const post of posts) {
      const text = plainText(post.content?.rendered || '');
      const title = plainText(post.title?.rendered || '');
      let link: URL;
      try { link = new URL(post.link); } catch { continue; }
      if (link.protocol !== 'https:' || link.hostname !== 'noticias.stf.jus.br') continue;
      if (!hasMention(title + ' ' + text, name)) continue;
      rows.push({ id: `stf-${post.id}`, author: title, date: String(post.date || '').slice(0,10), source: 'STF', kind: 'Notícia institucional', relation: 'Menção ao cliente', text, summary: excerpt(text || title, name), url: link.href, matchSource: (text ? 'Texto integral de notícia oficial do STF' : 'Título oficial do STF; corpo não disponibilizado') + ' — não é transcrição de sessão' });
    }
  }
  return rows;
}
const offsetIsFirst = (offset: unknown) => offset == null || Number(offset) === 0;
export async function communicationQuery(data: any) {
  const name = String(data.name || ''), identity = data.identity || {};
  const sourceFilter = data.sourceFilter ?? 'Todas as fontes';
  const camara = sourceFilter === 'Todas as fontes' || sourceFilter === 'Câmara';
  const senado = sourceFilter === 'Todas as fontes' || sourceFilter === 'Senado';
  const stf = sourceFilter === 'Todas as fontes' || sourceFilter === 'STF';
  const warnings: string[] = [], records: any[] = [];
  const sourceIssues: {source:string; date:string; url:string; reason:string; kind?:string}[] = [];
  const q = new URLSearchParams({ dataInicio: data.start, dataFim: data.end });
  const br = (d: string) => d.split('-').reverse().join('/');
  const found = await Promise.allSettled([
    camara ? read(L + '/ListarDiscursosPlenario?' + new URLSearchParams({ dataIni: br(data.start), dataFim: br(data.end), codigoSessao: '', parteNomeParlamentar: '', siglaPartido: '', siglaUF: '' })) : '<sessoesDiscursos/>',
    camara ? pages('/eventos?' + q) : [],
    senado ? read(`${S}/plenario/lista/discursos/${data.start.replaceAll('-', '')}/${data.end.replaceAll('-', '')}.json`) : '{}',
    (async () => {
      if (!camara || !offsetIsFirst(data.offset) || identity.source !== 'camara' || !/^\d+$/.test(String(identity.id))) return [];
      return pages(`/deputados/${identity.id}/discursos?${q}`);
    })(),
    stf ? stfCommunication(data, name) : [],
    senado ? senateMeetings(data) : [],
  ]);
  const tasks: any[] = [];
  found.forEach((f, i) => { if (f.status === 'rejected') {
    const source = ['Discursos em Plenário da Câmara', 'Eventos e comissões da Câmara', 'Senado', 'Falas do parlamentar', 'STF', 'Comissões do Senado'][i];
    warnings.push(`${source}: consulta indisponível; cobertura parcial.`);
    sourceIssues.push({ kind: 'source', source, date: data.start, url: [L, C + '/eventos', S, identity.source === 'camara' ? C + '/deputados/' + identity.id + '/discursos' : C, 'https://noticias.stf.jus.br/', S + '/comissao/agenda/' + data.start.replaceAll('-','')][i], reason: sourceError(f.reason) });
  } });
  if (offsetIsFirst(data.offset) && found[4].status === 'fulfilled') records.push(...found[4].value as any[]);
  if (found.every(f => f.status === 'rejected')) throw Error('Fontes oficiais indisponíveis.');
  const legacy = found[0].status === 'fulfilled' ? xml.parse(found[0].value as string) : {};
  for (const s of arr(legacy.sessoesDiscursos?.sessao)) for (const f of arr(s.fasesSessao?.faseSessao)) for (const d of arr(f.discursos?.discurso)) {
    tasks.push({ type: 'speech', id: [s.codigo.trim(), d.orador?.numero, d.numeroQuarto, d.numeroInsercao].join('-'), author: String(d.orador?.nome || ''), date: String(s.data).split('/').reverse().join('-'), summary: String(d.sumario || ''), url: L + '/obterInteiroTeorDiscursosPlenario?' + new URLSearchParams({ codSessao: s.codigo.trim(), numOrador: String(d.orador?.numero), numQuarto: String(d.numeroQuarto), numInsercao: String(d.numeroInsercao) }), source: 'Câmara', kind: 'Plenário' });
  }
  if (found[1].status === 'fulfilled') for (const e of found[1].value as any[]) {
    if (!String(e.situacao).startsWith('Encerrada') || String(e.descricaoTipo).includes('Plenária')) continue;
    tasks.push({ type: 'notes', id: `event-${e.id}`, date: e.dataHoraInicio.slice(0, 10), source: 'Câmara', kind: e.descricaoTipo, title: e.descricao, url: `https://escriba.camara.leg.br/escriba-servicosweb/html/${e.id}` });
  }
  if (found[2].status === 'fulfilled') {
    const raw = JSON.parse(found[2].value as string);
    for (const s of arr(raw.DiscursosSessao?.Sessoes?.Sessao)) for (const d of arr(s.Pronunciamentos?.Pronunciamento)) {
      const url = String(d.TextoIntegral || '');
      const textUrl = String(d.TextoIntegralTxt || '');
      const host = (() => { try { return new URL(url).hostname; } catch { return ''; } })();
      const row = { type: 'senate', id: String(d.CodigoPronunciamento), author: String(d.NomeAutor || ''), date: String(d.Data || '').slice(0,10), summary: String(d.Resumo || ''), url, source: 'Senado', kind: 'Pronunciamento', textUrl, diary: arr(d.Publicacoes?.Publicacao).map(p => ({ title: p.FontePublicacao, url: String(p.UrlDiario || '').replace(/^http:\/\/legis\.senado\.leg\.br\//, 'https://legis.senado.leg.br/'), page: p.PaginaInicial })) };
      if (host.endsWith('.senado.leg.br') && url.startsWith('https://') && /^https:\/\/legis\.senado\.leg\.br\/dadosabertos\/discurso\/texto-integral\/\d+$/.test(textUrl)) tasks.push(row);
      else if (speechName(row.author) === speechName(name) || hasMention(row.summary, name)) records.push({ ...row, relation: speechName(row.author) === speechName(name) ? 'Fala do cliente' : 'Menção ao cliente', matchSource: 'Resumo oficial; inteiro teor não disponibilizado' });
    }
  }
  if (found[5].status === 'fulfilled') for (const meeting of found[5].value as any[]) {
    if (!/^\d+$/.test(String(meeting.codigo))) continue;
    tasks.push({type:'senateNotes',id:`meeting-${meeting.codigo}`,date:String(meeting.dataInicio).slice(0,10),source:'Senado',kind:'Comissão · '+String(meeting.colegiadoCriador?.sigla || meeting.titulo || ''),url:`https://www25.senado.leg.br/web/atividade/notas-taquigraficas/-/notas/r/${meeting.codigo}`,textUrl:`${S}/taquigrafia/notas/reuniao/${meeting.codigo}`});
  }
  tasks.sort((a,b) => (a.source + a.id).localeCompare(b.source + b.id));
  const snapshot = createHash('sha256').update(tasks.map(t => t.source + t.id).join('|')).digest('hex');
  if (data.snapshot && data.snapshot !== snapshot) throw Error('A fonte publicou novos registros durante a leitura. Inicie uma nova consulta para evitar lacunas.');
  const offset = Number(data.offset) || 0;
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > tasks.length) throw Error('Etapa de consulta inválida.');
  const batch = tasks.slice(offset, offset + 12);
  let missing = 0, failed = 0;
  const unavailable: { source: string; date: string; url: string; reason: string; kind?:string }[] = [...sourceIssues];
  if (offset === 0 && found[3].status === 'fulfilled') for (const d of found[3].value as any[]) {
    const text = restSpeechText(d.transcricao || '');
    records.push({ id: `own-${identity.id}-${d.dataHoraInicio}-${createHash('sha256').update(text || d.sumario || '').digest('hex').slice(0,12)}`, author: name, date: d.dataHoraInicio?.slice(0,10), source: 'Câmara', kind: d.tipoDiscurso, summary: d.sumario || '', text, relation: 'Fala do cliente', matchSource: text ? 'Transcrição oficial — identificação parlamentar' : 'Resumo oficial', url: d.urlTexto || `https://www.camara.leg.br/deputados/${identity.id}`, audio: d.urlAudio || '', video: d.urlVideo || '' });
  }
  for (let i = 0; i < batch.length; i += 6) await Promise.all(batch.slice(i, i + 6).map(async t => {
    try {
      const raw = await read(t.textUrl || t.url);
      if (t.type === 'senateNotes') {
        for (const section of senateNoteSections(raw)) {
          const own = speechName(section.author) === speechName(name);
          if (own || hasMention(section.text,name)) records.push({...t,id:t.id+'-'+section.id,author:section.author,text:section.text,summary:own?section.text.slice(0,1100):excerpt(section.text,name),relation:own?'Fala do cliente':'Menção ao cliente',matchSource:'Texto oficial das notas taquigráficas do Senado'});
        }
      } else if (t.type === 'notes') {
        const sections = noteSections(raw);
        if (!sections.length) { missing++; unavailable.push({kind:'document',source:t.source,date:t.date,url:t.url,reason:'Notas taquigráficas não publicadas ou formato de transcrição não reconhecido.'}); return; }
        for (const [index,s] of sections.entries()) {
          const own = identity.source === 'camara' && s.deputyId ? s.deputyId === String(identity.id) : speechName(s.author) === speechName(name);
          if (own || hasMention(s.text, name)) records.push({ ...t, id: `${t.id}-${index}`, author: s.author, text: s.text, summary: own ? s.text.slice(0,1100) : excerpt(s.text,name), relation: own ? 'Fala do cliente' : 'Menção ao cliente', matchSource: 'Texto integral — notas taquigráficas', url: t.url + (s.anchor ? '#' + s.anchor : '') });
        }
      } else {
        const text = t.type === 'speech' ? decodeSpeechXml(raw) : raw.trim();
        if (!text.trim()) throw Error('Transcrição vazia');
        const own = speechName(t.author) === speechName(name);
        if (own || hasMention(text, name)) records.push({ ...t, text, summary: own ? t.summary || text.slice(0,1100) : excerpt(text,name), relation: own ? 'Fala do cliente' : 'Menção ao cliente', matchSource: 'Texto integral oficial' });
      }
    } catch (e: any) {
      if (['notes','senateNotes'].includes(t.type) && /HTTP 404/.test(e.message)) missing++; else failed++;
      unavailable.push({ kind:'document', source: t.source, date: t.date, url: t.url, reason: t.type === 'senateNotes' && /HTTP 404/.test(e.message) ? 'O Senado ainda não disponibilizou notas taquigráficas desta reunião pela API.' : sourceError(e) });
      if (t.author && (speechName(t.author) === speechName(name) || hasMention(t.summary, name))) records.push({ ...t, relation: speechName(t.author) === speechName(name) ? 'Fala do cliente' : 'Menção ao cliente', matchSource: 'Resumo oficial; falha na leitura do inteiro teor' });
    }
  }));
  if (failed) warnings.push(`${failed} transcrição(ões) não puderam ser lidas nesta etapa. O resultado não cobre essas falas.`);
  if (missing) warnings.push(`${missing} evento(s) sem notas taquigráficas publicadas ou legíveis nesta etapa.`);
  return { rows: records, warnings, snapshot, nextOffset: offset + batch.length < tasks.length ? offset + batch.length : null, scanned: offset + batch.length, total: tasks.length, failed, missing, unavailable, checkedAt: new Date().toISOString(), subscriptionUrl: identity.source === 'camara' ? `https://www.camara.leg.br/boletins/deputados/subscricoes?texParametroInscricao=${identity.id}` : '', scope: 'Câmara e Senado: discursos e notas taquigráficas oficiais disponíveis. STF: notícias institucionais pela API oficial, com busca no texto integral; não inclui a transcrição de todas as sessões nem todos os processos. Só aparecem falas identificadas ou menções nominais ao cliente. Publicações indisponíveis ficam no botão Erros.' };
}
