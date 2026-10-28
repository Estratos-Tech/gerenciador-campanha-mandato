import { load } from 'cheerio';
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
  if (/^\{\\rtf/.test(html)) throw Error('Transcrição RTF não pesquisável');
  return plainText(html);
}
const cache = new Map<string, { until: number; value: string }>();
async function read(url: string) {
  const hit = cache.get(url);
  if (hit && hit.until > Date.now()) return hit.value;
  const r = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { Accept: 'application/json,text/html,application/xml,text/plain,*/*' } });
  if (!r.ok) throw Error(`Fonte oficial HTTP ${r.status}`);
  const value = await r.text();
  if (cache.size > 300 || [...cache.values()].reduce((n, v) => n + v.value.length, 0) + value.length > 20000000) cache.clear();
  cache.set(url, { until: Date.now() + 300000, value });
  return value;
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
export async function communicationQuery(data: any) {
  const name = String(data.name || ''), identity = data.identity || {};
  const warnings: string[] = [], records: any[] = [];
  const q = new URLSearchParams({ dataInicio: data.start, dataFim: data.end });
  const br = (d: string) => d.split('-').reverse().join('/');
  const found = await Promise.allSettled([
    read(L + '/ListarDiscursosPlenario?' + new URLSearchParams({ dataIni: br(data.start), dataFim: br(data.end), codigoSessao: '', parteNomeParlamentar: '', siglaPartido: '', siglaUF: '' })),
    pages('/eventos?' + q),
    read(`${S}/plenario/lista/discursos/${data.start.replaceAll('-', '')}/${data.end.replaceAll('-', '')}.json`),
    (async () => {
      if (identity.source !== 'camara' || !/^\d+$/.test(String(identity.id))) return [];
      return pages(`/deputados/${identity.id}/discursos?${q}`);
    })(),
  ]);
  const tasks: any[] = [];
  found.forEach((f, i) => { if (f.status === 'rejected') warnings.push(`${['Discursos em Plenário da Câmara', 'Eventos e comissões da Câmara', 'Senado', 'Falas do parlamentar'][i]}: consulta indisponível; cobertura parcial.`); });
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
  tasks.sort((a,b) => (a.source + a.id).localeCompare(b.source + b.id));
  const snapshot = createHash('sha256').update(tasks.map(t => t.source + t.id).join('|')).digest('hex');
  if (data.snapshot && data.snapshot !== snapshot) throw Error('A fonte publicou novos registros durante a leitura. Inicie uma nova consulta para evitar lacunas.');
  const offset = Number(data.offset) || 0;
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > tasks.length) throw Error('Etapa de consulta inválida.');
  const batch = tasks.slice(offset, offset + 24);
  let missing = 0, failed = 0;
  const unavailable: { source: string; date: string; url: string; reason: string }[] = [];
  if (offset === 0 && found[3].status === 'fulfilled') for (const d of found[3].value as any[]) {
    const text = plainText(d.transcricao || '');
    records.push({ id: `own-${identity.id}-${d.dataHoraInicio}-${createHash('sha256').update(text || d.sumario || '').digest('hex').slice(0,12)}`, author: name, date: d.dataHoraInicio?.slice(0,10), source: 'Câmara', kind: d.tipoDiscurso, summary: d.sumario || '', text, relation: 'Fala do cliente', matchSource: text ? 'Transcrição oficial — identificação parlamentar' : 'Resumo oficial', url: d.urlTexto || `https://www.camara.leg.br/deputados/${identity.id}`, audio: d.urlAudio || '', video: d.urlVideo || '' });
  }
  for (let i = 0; i < batch.length; i += 6) await Promise.all(batch.slice(i, i + 6).map(async t => {
    try {
      const raw = await read(t.type === 'senate' ? t.textUrl : t.url);
      if (t.type === 'notes') {
        const sections = noteSections(raw);
        if (!sections.length) { missing++; return; }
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
      if (t.type === 'notes' && /HTTP 404/.test(e.message)) missing++; else failed++;
      unavailable.push({ source: t.source, date: t.date, url: t.url, reason: e.message || 'Leitura indisponível' });
      if (t.author && (speechName(t.author) === speechName(name) || hasMention(t.summary, name))) records.push({ ...t, relation: speechName(t.author) === speechName(name) ? 'Fala do cliente' : 'Menção ao cliente', matchSource: 'Resumo oficial; falha na leitura do inteiro teor' });
    }
  }));
  if (failed) warnings.push(`${failed} transcrição(ões) não puderam ser lidas nesta etapa. O resultado não cobre essas falas.`);
  if (missing) warnings.push(`${missing} evento(s) sem notas taquigráficas publicadas ou legíveis nesta etapa.`);
  return { rows: records, warnings, snapshot, nextOffset: offset + batch.length < tasks.length ? offset + batch.length : null, scanned: offset + batch.length, total: tasks.length, failed, missing, unavailable, checkedAt: new Date().toISOString(), subscriptionUrl: identity.source === 'camara' ? `https://www.camara.leg.br/boletins/deputados/subscricoes?texParametroInscricao=${identity.id}` : '', scope: 'Busca nas transcrições oficiais publicadas do Plenário e nas notas disponíveis de eventos e comissões. Menções usam o nome parlamentar, sem depender de resumo. Falas ainda não transcritas e publicações indisponíveis não estão cobertas; confira a origem e o contexto.' };
}
