import { inflateRawSync } from 'node:zlib';
import { parse } from 'csv-parse/sync';
import { getStorage, getDownloadURL } from 'firebase-admin/storage';
import { randomUUID, createHash } from 'node:crypto';

const CDN = 'https://cdn.tse.jus.br/estatistica/sead/odsele';
type Entry = { name: string; size: number; compressed: number; offset: number; method: number };
const indexes = new Map<string, { time: number; entries: Entry[] }>();
const candidates = new Map<string, { time: number; rows: any[] }>();
async function range(url: string, value: string) {
  const r = await fetch(url, { headers: { Range: value }, signal: AbortSignal.timeout(30000) });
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
async function directory(url: string) {
  const hit = indexes.get(url);
  if (hit && Date.now() - hit.time < 3600000) return hit.entries;
  const tail = await range(url, 'bytes=-65557');
  let p = tail.length - 22;
  while (p >= 0 && tail.readUInt32LE(p) !== 0x06054b50) p--;
  if (p < 0) throw Error('Índice do acervo TSE inválido.');
  const size = tail.readUInt32LE(p + 12), start = tail.readUInt32LE(p + 16);
  if (size > 15000000 || start === 0xffffffff) throw Error('Índice TSE excede o limite suportado.');
  const entries = zipDirectory(await range(url, `bytes=${start}-${start + size - 1}`));
  if (indexes.size > 64) indexes.clear();
  indexes.set(url, { time: Date.now(), entries });
  return entries;
}
async function readEntry(url: string, entry: Entry, limit = 15000000) {
  if (entry.size > limit || entry.compressed > limit) throw Error('Documento TSE excede o tamanho permitido.');
  const h = await range(url, `bytes=${entry.offset}-${entry.offset + 29}`);
  if (h.readUInt32LE(0) !== 0x04034b50) throw Error('Cabeçalho TSE inválido.');
  const start = entry.offset + 30 + h.readUInt16LE(26) + h.readUInt16LE(28);
  const data = await range(url, `bytes=${start}-${start + entry.compressed - 1}`);
  const result = entry.method === 0 ? data : entry.method === 8 ? inflateRawSync(data, { maxOutputLength: limit }) : null;
  if (!result || result.length !== entry.size) throw Error('Documento TSE incompleto.');
  return result;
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
