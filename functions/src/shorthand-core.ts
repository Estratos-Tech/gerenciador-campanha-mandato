export function baselineWindow(now: Date = new Date()): { from: string; to: string; days: string[] } {
  if (!Number.isFinite(now.getTime())) throw new Error('Data inválida.');
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const part = (type: string) => parts.find(p => p.type === type)!.value;
  // UTC is only a calendar arithmetic carrier, not the timezone of the input.
  const today = new Date(`${part('year')}-${part('month')}-${part('day')}T00:00:00.000Z`);
  const days = Array.from({ length: 30 }, (_, i) => {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() - 30 + i);
    return date.toISOString().slice(0, 10);
  });
  return { from: days[0], to: days[29], days };
}

export function normalizeText(value: string): string {
  return value.normalize('NFD').toLowerCase().replace(/\p{M}/gu, '');
}

export function keywordInput(value: unknown): string[] {
  if (typeof value !== 'string') throw new Error('As palavras-chave devem ser uma string.');
  const input = value.trim();
  const length = Array.from(input).length;
  if (length < 2 || length > 150) throw new Error('Informe palavras-chave com 2 a 150 caracteres.');
  const tokens = input.split(/\s+/u).map(normalizeText);
  if (tokens.length > 10) throw new Error('Informe no máximo 10 palavras-chave.');
  if (tokens.some(token => !token)) throw new Error('Informe palavras-chave válidas.');
  return tokens;
}

const segmenter = new Intl.Segmenter('pt-BR', { granularity: 'grapheme' });

function indexedText(text: string): { normalized: string; starts: number[]; ends: number[] } {
  let normalized = '';
  const starts: number[] = [];
  const ends: number[] = [];
  for (const { segment, index } of segmenter.segment(text)) {
    for (const char of normalizeText(segment)) {
      if (/\s/u.test(char)) {
        if (normalized.endsWith(' ')) {
          ends[ends.length - 1] = index + segment.length;
          continue;
        }
        normalized += ' ';
        starts.push(index);
        ends.push(index + segment.length);
      } else {
        normalized += char;
        for (let i = 0; i < char.length; i++) {
          starts.push(index);
          ends.push(index + segment.length);
        }
      }
    }
  }
  return { normalized, starts, ends };
}

function phrase(value: string): string {
  return normalizeText(value).trim().replace(/\s+/gu, ' ');
}

// At most 500 UTF-16 units, with neither surrogate pairs nor graphemes split.
function excerptAt(text: string, index: number): string {
  const desired = Math.max(0, Math.min(index - 200, text.length - 500));
  let start = 0;
  let end = 0;
  for (const item of segmenter.segment(text)) {
    if (item.index <= desired) start = item.index;
    else break;
  }
  for (const item of segmenter.segment(text.slice(start))) {
    const next = start + item.index + item.segment.length;
    if (next - start > 500) break;
    end = next;
  }
  return text.slice(start, end);
}

/** Only occurrences ending after ownedFrom belong to this part (prefix is context only). */
export function countMentions(text: string, name: string, ownedFrom = 0): { count: number; excerpt: string } {
  const needle = phrase(name);
  if (Array.from(needle).length < 2 || !phrase(text).includes(needle)) return { count: 0, excerpt: '' };
  const indexed = indexedText(text);
  let count = 0;
  let first = -1;
  let cursor = 0;
  while (cursor <= indexed.normalized.length - needle.length) {
    const index = indexed.normalized.indexOf(needle, cursor);
    if (index < 0) break;
    const end = index + needle.length;
    const previousWidth = index > 1 && /[\uDC00-\uDFFF]/.test(indexed.normalized[index - 1]) ? 2 : 1;
    const before = indexed.normalized.slice(Math.max(0, index - previousWidth), index);
    const after = String.fromCodePoint(indexed.normalized.codePointAt(end) ?? 0);
    if (!/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after)) {
      if (indexed.ends[end - 1] > ownedFrom) {
        if (first < 0) first = indexed.starts[index];
        count++;
      }
      cursor = end;
    } else {
      cursor = index + 1;
    }
  }
  return { count, excerpt: first < 0 ? '' : excerptAt(text, first) };
}

export function searchExcerpt(text: string, terms: string[]): string {
  const indexed = indexedText(text);
  let first = -1;
  for (const term of terms) {
    const needle = phrase(term);
    if (!needle) continue;
    const index = indexed.normalized.indexOf(needle);
    if (index >= 0 && (first < 0 || index < first)) first = index;
  }
  return excerptAt(text, first < 0 ? 0 : indexed.starts[first]);
}

export function matchesKeywords(text: string, terms: string[]): boolean {
  const normalized = normalizeText(text);
  return terms.every(term => normalized.includes(normalizeText(term)));
}
