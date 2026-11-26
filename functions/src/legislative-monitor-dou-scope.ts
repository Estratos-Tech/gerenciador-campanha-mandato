import { normalizeMatchText } from './legislative-monitor-core';

export type DouFederalScope = 'decree' | 'provisional-measure' | 'sus-ordinance' | 'budget-ordinance';

export function douFederalCandidate(record: { artType?: unknown; hierarchyList?: unknown }): DouFederalScope | null | undefined {
  if (typeof record.artType !== 'string' || !record.artType.trim() ||
      !Array.isArray(record.hierarchyList) || !record.hierarchyList.length ||
      record.hierarchyList.some((part) => typeof part !== 'string' || !part.trim())) {
    return undefined;
  }

  const type = normalizeMatchText(record.artType.trim());
  const agencies = record.hierarchyList.map((agency) => normalizeMatchText(agency.trim()));
  if (agencies[0] === 'atos do poder executivo' || agencies[0] === 'presidencia da republica') {
    if (type === 'medida provisoria') return 'provisional-measure';
    if (type === 'decreto numerado' || type === 'decreto') return 'decree';
  }
  if (type === 'portaria') {
    if (agencies[0] === 'ministerio da saude') return 'sus-ordinance';
    if (agencies[0] === 'ministerio do planejamento e orcamento') return 'budget-ordinance';
  }
  return null;
}

export function confirmsFederalScope(scope: DouFederalScope, summary: string, body: string): boolean {
  const subject = normalizeMatchText(summary.trim());
  switch (scope) {
    case 'provisional-measure':
      return true;
    case 'decree':
      return /\b(?:regulamenta|regulamentacao)\b/.test(subject);
    case 'sus-ordinance':
      return /^(?:altera|aprova|atualiza|define|disciplina|dispoe|estabelece|inclui|institui|regulamenta|revoga)\b/.test(subject)
        && /\b(?:sus|sistema unico de saude)\b/.test(normalizeMatchText(body));
    case 'budget-ordinance':
      return /\b(?:programacao (?:orcamentaria|financeira)|alterac(?:ao|oes) orcamentarias?|credito (?:adicional|especial|extraordinario|suplementar))\b/.test(subject);
  }
}
