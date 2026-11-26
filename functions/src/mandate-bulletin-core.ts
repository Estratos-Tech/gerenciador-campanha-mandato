export type CollectionCoverage = {
  status: 'complete' | 'partial' | 'unavailable';
  unavailableSources?: string[];
  notes?: string[];
};

export type BulletinOccurrence = {
  id: string;
  title: string;
  summary?: string;
  publishedAt?: string;
  source?: string;
  officialUrl?: string;
  matchedTermIds?: string[];
};

export function dedupeOccurrences<T extends BulletinOccurrence>(rows: T[]): T[] {
  const unique = new Map<string, T>();
  for (const row of rows) {
    if (!row?.id) continue;
    const previous = unique.get(row.id);
    if (!previous) {
      unique.set(row.id, { ...row, matchedTermIds: [...new Set(row.matchedTermIds ?? [])] });
      continue;
    }
    unique.set(row.id, {
      ...previous,
      ...row,
      matchedTermIds: [...new Set([...(previous.matchedTermIds ?? []), ...(row.matchedTermIds ?? [])])],
    });
  }
  return [...unique.values()];
}

export function deliveryDecision(coverage: CollectionCoverage, occurrences: BulletinOccurrence[]): 'send' | 'empty' | 'hold' {
  if (occurrences.length) return 'send';
  return coverage.status === 'complete' ? 'empty' : 'hold';
}

export function bulletinWindowKey(now: Date): string {
  const values = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  const slot = values.hour === '07' ? '07' : values.hour === '16' ? '16' : null;
  if (!slot) throw new Error('Horário de boletim fora da janela 07h/16h.');
  return `${values.year}-${values.month}-${values.day}@${slot}`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
}

export function renderBulletin(occurrences: BulletinOccurrence[], coverage: CollectionCoverage, windowKey: string) {
  const slot = windowKey.slice(-2);
  const partial = coverage.status !== 'complete';
  const coverageDetails = [...new Set([...(coverage.unavailableSources ?? []), ...(coverage.notes ?? [])])];
  const coverageText = partial
    ? `Cobertura ${coverage.status === 'unavailable' ? 'indisponível' : 'parcial'}${coverageDetails.length ? `: ${coverageDetails.join(' · ')}.` : '.'} Novidades confirmadas neste boletim são exibidas abaixo.`
    : '';
  const items = dedupeOccurrences(occurrences);
  const text = [
    `Mandato Prime — novidades do boletim das ${slot}h`,
    partial ? coverageText : '',
    ...items.map((item) => [
      item.title,
      item.summary || '',
      item.source ? `Fonte: ${item.source}` : '',
      item.publishedAt ? `Publicado em: ${item.publishedAt}` : '',
      /^https:\/\//i.test(item.officialUrl ?? '') ? item.officialUrl! : '',
    ].filter(Boolean).join('\n')),
  ].filter(Boolean).join('\n\n');
  const htmlItems = items.map((item) => {
    const title = escapeHtml(item.title);
    const link = /^https:\/\//i.test(item.officialUrl ?? '') ? `<a href="${escapeHtml(item.officialUrl!)}">${title}</a>` : title;
    return `<li><strong>${link}</strong>${item.summary ? `<p>${escapeHtml(item.summary)}</p>` : ''}${item.source ? `<p>Fonte: ${escapeHtml(item.source)}</p>` : ''}${item.publishedAt ? `<p>Publicado em: ${escapeHtml(item.publishedAt)}</p>` : ''}</li>`;
  }).join('');
  const html = `<main><h1>Mandato Prime — novidades do boletim das ${slot}h</h1>${partial ? `<p>${escapeHtml(coverageText)}</p>` : ''}<ul>${htmlItems}</ul></main>`;
  return { subject: `Mandato Prime — ${items.length} novidade${items.length === 1 ? '' : 's'} às ${slot}h`, text, html };
}
