import { createInflateRaw, inflateRawSync } from 'node:zlib';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parse as streamCsv } from 'csv-parse';
import { parse } from 'csv-parse/sync';
import { getStorage, getDownloadURL } from 'firebase-admin/storage';
import { randomUUID, createHash } from 'node:crypto';

const CDN = 'https://cdn.tse.jus.br/estatistica/sead/odsele';
type Entry = { name: string; size: number; compressed: number; offset: number; method: number };
const indexes = new Map<string, { time: number; entries: Entry[] }>();
const candidates = new Map<string, { time: number; rows: any[] }>();
async function range(url: string, value: string, request: typeof fetch = fetch) {
  const r = await request(url, { headers: { Range: value }, signal: AbortSignal.timeout(30000) });
  if (r.status !== 206) throw Error(`O acervo TSE não respondeu à leitura parcial (HTTP ${r.status}).`);
  return Buffer.from(await r.arrayBuffer());
}
export function zipDirectory(b: Buffer): Entry[] {
  const rows: Entry[] = [];
  for (let p = 0; p + 46 <= b.length;) {
    if (b.readUInt32LE(p) !== 0x02014b50) break;
    const n = b.readUInt16LE(p + 28), extra = b.readUInt16LE(p + 30), comment = b.readUInt16LE(p + 32);
    rows.push({ name: b.subarray(p + 46, p + 46 + n).toString('utf8'), method: b.readUInt16LE(p + 10), compressed: b.readUInt32LE(p + 20), size: b.readUInt32LE(p + 24), offset: b.readUInt32LE(p + 42) });
    p += 46 + n + extra + comment;
  }
  return rows;
}
async function directory(url: string, request: typeof fetch = fetch) {
  const hit = indexes.get(url);
  if (hit && Date.now() - hit.time < 3600000) return hit.entries;
  const tail = await range(url, 'bytes=-65557', request);
  let p = tail.length - 22;
  while (p >= 0 && tail.readUInt32LE(p) !== 0x06054b50) p--;
  if (p < 0) throw Error('Índice do acervo TSE inválido.');
  const size = tail.readUInt32LE(p + 12), start = tail.readUInt32LE(p + 16);
  if (size > 15000000 || start === 0xffffffff) throw Error('Índice TSE excede o limite suportado.');
  const entries = zipDirectory(await range(url, `bytes=${start}-${start + size - 1}`, request));
  if (indexes.size > 64) indexes.clear();
  indexes.set(url, { time: Date.now(), entries });
  return entries;
}
async function readEntry(url: string, entry: Entry, limit = 15000000, request: typeof fetch = fetch) {
  if (entry.size > limit || entry.compressed > limit) throw Error('Documento TSE excede o tamanho permitido.');
  const h = await range(url, `bytes=${entry.offset}-${entry.offset + 29}`, request);
  if (h.readUInt32LE(0) !== 0x04034b50) throw Error('Cabeçalho TSE inválido.');
  const start = entry.offset + 30 + h.readUInt16LE(26) + h.readUInt16LE(28);
  const data = await range(url, `bytes=${start}-${start + entry.compressed - 1}`, request);
  const result = entry.method === 0 ? data : entry.method === 8 ? inflateRawSync(data, { maxOutputLength: limit }) : null;
  if (!result || result.length !== entry.size) throw Error('Documento TSE incompleto.');
  return result;
}

/** Bounded streaming scan: no full uncompressed archive or personal columns are retained. */
export async function scanPublicTseCsv(url: string, filename: string, onRecord: (row: Record<string, string>) => void,
  request: typeof fetch = fetch, signal = AbortSignal.timeout(45_000)) {
  if (!/^https:\/\/cdn\.tse\.jus\.br\/estatistica\/sead\/odsele\/(votacao_candidato_munzona|detalhe_votacao_munzona)\/\1_(2018|2022)\.zip$/.test(url)) throw Error('Fonte não suportada.');
  const guarded: typeof fetch = (input, init) => request(input, { ...init, signal: AbortSignal.any([signal, ...(init?.signal ? [init.signal] : [])]) });
  const entry = (await directory(url, guarded)).find(item => item.name === filename);
  if (!entry || entry.size > 536870912 || entry.compressed > 67108864 || ![0, 8].includes(entry.method)) throw Error('Recorte excede o limite de leitura.');
  const header = await range(url, `bytes=${entry.offset}-${entry.offset + 29}`, guarded);
  if (header.readUInt32LE(0) !== 0x04034b50) throw Error('Cabeçalho inválido.');
  const start = entry.offset + 30 + header.readUInt16LE(26) + header.readUInt16LE(28);
  const bytes = await range(url, `bytes=${start}-${start + entry.compressed - 1}`, guarded);
  if (bytes.length !== entry.compressed) throw Error('Fonte incompleta.');
  let size = 0;
  const digest = createHash('sha256');
  const decoder = new TextDecoder('windows-1252');
  const decode = new Transform({ transform(chunk, _encoding, callback) {
    size += chunk.length;
    if (size > entry.size) return callback(Error('Fonte excede o tamanho declarado.'));
    digest.update(chunk);
    callback(null, decoder.decode(chunk, { stream: true }));
  }, flush(callback) { callback(null, decoder.decode()); } });
  const source = Readable.from([bytes]);
  const inflated = entry.method === 8 ? source.pipe(createInflateRaw()) : source;
  let recordFailure: unknown;
  try {
    await pipeline(inflated, decode, streamCsv({ columns: true, delimiter: ';', bom: true, skip_empty_lines: true, max_record_size: 100_000 }), async records => {
      for await (const row of records) { signal.throwIfAborted(); try { onRecord(row); } catch (error) { recordFailure = error; throw error; } }
    }, { signal });
  } catch (error) { throw recordFailure ?? error; }
  if (size !== entry.size) throw Error('Fonte incompleta.');
  return { contentHash: digest.digest('hex'), source: url };
}

/** Match transient personal columns, retaining only public electoral identifiers. */
export function matchMandateRegistration(row: any, identity: { year: number; uf: string; office: number; legalName: string; birthDate: string }) {
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  const birth = String(row.DT_NASCIMENTO || '').split('/').reverse().join('-');
  if (Number(row.ANO_ELEICAO) !== identity.year || Number(row.CD_CARGO) !== identity.office ||
      String(row.SG_UF || '').toLowerCase() !== identity.uf ||
      normalize(String(row.NM_TIPO_ELEICAO || '')) !== 'ELEICAO ORDINARIA' ||
      !identity.legalName.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(identity.birthDate) ||
      normalize(String(row.NM_CANDIDATO || '')) !== normalize(identity.legalName) || birth !== identity.birthDate) return null;
  if (!/^\d{2,5}$/.test(String(row.NR_CANDIDATO)) || !/^\d{1,18}$/.test(String(row.SQ_CANDIDATO))) return null;
  return { year: identity.year, office: identity.office, uf: identity.uf, number: String(row.NR_CANDIDATO), sequence: String(row.SQ_CANDIDATO),
    sourceUpdatedAt: [row.DT_GERACAO, row.HH_GERACAO].filter(Boolean).join(' ') || null };
}

export async function archiveMandateCandidate(identity: { year: number; uf: string; office: number | readonly number[]; legalName: string; birthDate: string }, request: typeof fetch = fetch) {
  const offices = Array.isArray(identity.office) ? identity.office : [identity.office];
  if (![2018, 2022, 2026].includes(identity.year) || !/^[a-z]{2}$/.test(identity.uf) || !offices.length ||
      offices.length > 2 || new Set(offices).size !== offices.length || offices.some(office => ![5, 6].includes(office))) throw Error('Recorte não suportado.');
  const source = `${CDN}/consulta_cand/consulta_cand_${identity.year}.zip`;
  const entry = (await directory(source, request)).find(e => e.name === `consulta_cand_${identity.year}_${identity.uf.toUpperCase()}.csv`);
  if (!entry) throw Error('Cadastro eleitoral indisponível.');
  const bytes = await readEntry(source, entry, 128000000, request);
  const matches = parse(new TextDecoder('windows-1252').decode(bytes), { columns: true, delimiter: ';', skip_empty_lines: true, bom: true,
    on_record: (row: any) => offices.map(office => matchMandateRegistration(row, { ...identity, office })).find(Boolean) || null }) as ReturnType<typeof matchMandateRegistration>[];
  const unique = new Map(matches.filter(Boolean).map(row => [JSON.stringify([row!.year, row!.office, row!.uf, row!.number, row!.sequence]), row!]));
  if (unique.size !== 1) return null;
  const { sourceUpdatedAt, ...binding } = [...unique.values()][0];
  return { binding, source, sourceUpdatedAt };
}
export function filterCandidates(rows: any[], office: string, territory: string) {
  return rows.filter(r => String(r.CD_CARGO) === office && (office === '1' || String(r.SG_UE) === territory))
    .map(r => ({ id: String(r.SQ_CANDIDATO), name: r.NM_URNA_CANDIDATO || r.NM_CANDIDATO, party: r.SG_PARTIDO, uf: r.SG_UF, office, territory }));
}
export async function archiveCandidates(year: number, uf: string, office: string, territory: string) {
  const key = `${year}-${uf}`;
  let hit = candidates.get(key);
  if (!hit || Date.now() - hit.time > 3600000) {
    const url = `${CDN}/consulta_cand/consulta_cand_${year}.zip`;
    const entry = (await directory(url)).find(e => e.name === `consulta_cand_${year}_${uf}.csv`);
    if (!entry) throw Error('Catálogo de candidaturas não disponível no acervo TSE.');
    const bytes = await readEntry(url, entry, 128000000);
    const rows = parse(new TextDecoder('windows-1252').decode(bytes), { columns: true, delimiter: ';', skip_empty_lines: true, bom: true,
      on_record: (r: any) => ({ CD_CARGO: r.CD_CARGO, SG_UE: r.SG_UE, SQ_CANDIDATO: r.SQ_CANDIDATO, NM_URNA_CANDIDATO: r.NM_URNA_CANDIDATO, SG_PARTIDO: r.SG_PARTIDO, SG_UF: r.SG_UF }) });
    // Keep only public display fields, discarding personal columns while parsing.
    hit = { time: Date.now(), rows };
    if (candidates.size >= 3) candidates.clear();
    candidates.set(key, hit);
  }
  return filterCandidates(hit.rows, office, territory);
}
export async function archiveProposals(year: number, uf: string, id: string) {
  const sourceUrl = `${CDN}/proposta_governo/proposta_governo_${year}_${uf}.zip`;
  const entries = (await directory(sourceUrl)).filter(e => new RegExp(`(?:^|/)${year}${uf}${id}_\\d+\\.pdf$`, 'i').test(e.name));
  return { sourceUrl, entries, read: (entry: Entry) => readEntry(sourceUrl, entry) };
}
export async function savePublicProposal(year: number, uf: string, id: string, filename: string, bytes: Uint8Array) {
  const file = getStorage().bucket().file(`public-proposals/${year}/${uf}/${id}/${createHash('sha256').update(bytes).digest('hex').slice(0,16)}-${filename.split('/').pop()}`);
  if (!(await file.exists())[0]) {
    await file.save(Buffer.from(bytes), { resumable: false, metadata: { contentType: 'application/pdf', cacheControl: 'public,max-age=3600', metadata: { firebaseStorageDownloadTokens: randomUUID(), source: 'TSE - Dados Abertos' } } });
  }
  return getDownloadURL(file);
}
